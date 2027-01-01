import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, before, beforeEach, describe, it, mock } from 'node:test';

import { io } from 'socket.io-client';

import { PASSWORD, startApp } from '../helpers/app.js';

const { default: PlaylistDatabase } = await import('../../src/db/PlaylistDatabase.js');
const { default: PlaylistVideoDatabase } = await import('../../src/db/PlaylistVideoDatabase.js');
const { default: RandomPlaylistDatabase } = await import('../../src/db/RandomPlaylistDatabase.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: RandomPlan } = await import('../../src/queue/RandomPlan.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Socket } = await import('../../src/Socket.js');
const { default: Config } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: ScheduleExport, SCHEDULE_PATH } = await import('../../src/utils/ScheduleExport.js');
const { default: StreamInfo } = await import('../../src/utils/StreamInfo.js');

const HOUR = 3600;
const ids = () => RandomPlan.getAll().map(({ id }) => id);
const readFile = () => JSON.parse(fs.readFileSync(SCHEDULE_PATH, 'utf8'));
const addVideo = (id, length = HOUR, values = {}) => VideoDatabase.createVideo({
	id, title: `Title ${id}`, gameId: '499973', thumbnail_url: '/thumbnails/a.jpg', length, source_type: 'local', file_path: `/home/someone/${id}.mp4`, ...values,
});
const addRandom = async (names, length) => {
	for (const id of names) await addVideo(id, length);
	await RandomPlaylistDatabase.addVideos(names);
};
const setEnabled = schedule_enabled => Config.update('stream_info', { schedule_enabled });

describe('Schedule export', () => {
	let app;

	before(async () => {
		// Runs by itself three seconds later, which may be in the middle of another test
		mock.method(ScheduleExport, 'request', () => {});
		app = await startApp();
	});
	after(() => app.stop());

	beforeEach(async () => {
		setEnabled(false);
		Config.useRandomPlaylist = true;
		Config.useEntireRandomPlaylist = false;
		for (const table of ['random_playlist', 'playlist_videos', 'playlists', 'videos']) await VideoDatabase.knex(table).del();
		VideoQueue.db.data = VideoQueue.getDefaultData();
		VideoQueue.upNext = null;
		RandomPlan.db.data = RandomPlan.getDefaultData();
		Object.assign(ScheduleExport, { latest: null, content: '', isWritten: false });
		StreamInfo.endsAt = 0;
		Socket.playback = null;
		Socket.playerSockets.clear();
		Socket.playersLeftAt = 0;
		fs.rmSync(PATHS.streamInfoDir, { recursive: true, force: true });
		setEnabled(true);
	});

	it('plans 24 hours, 200 videos at most, and repeats nothing before every video had its turn', async () => {
		const names = ['a', 'b', 'c', 'd', 'e'];
		await addRandom(names);

		for (let round = 0; round < 20; round++) {
			RandomPlan.db.data = RandomPlan.getDefaultData();
			await RandomPlan.update(4 * HOUR, 'a');
			const planned = ids();
			assert.equal(planned.length, 20);
			assert.notEqual(planned[0], 'a');
			for (let i = 0; i < 20; i += 5) assert.deepEqual(planned.slice(i, i + 5).sort(), names);
			assert.ok(planned.every((id, i) => id !== planned[i + 1]), `the same video twice in a row: ${planned}`);
		}

		// A queue that is longer than a day still leaves one to prepare
		RandomPlan.db.data = RandomPlan.getDefaultData();
		await RandomPlan.update(30 * HOUR);
		assert.equal(ids().length, 1);

		await VideoDatabase.knex('videos').update({ length: 0 });
		await RandomPlan.update(0);
		assert.equal(ids().length, 200);
	});

	it('plays the plan in its order, after the queue, and adds new videos at the end', async () => {
		await addRandom(['a', 'b', 'c', 'd']);
		await addVideo('queued');
		await ScheduleExport.update();
		const planned = ids();

		const queued = await VideoDatabase.getVideo('queued');
		await VideoQueue.add([queued, queued]);
		for (const expected of ['queued', ...planned.slice(0, 6)]) {
			const next = await VideoQueue.advanceQueue();
			assert.equal(next.id, expected);
			assert.ok(ids().length > 0);
		}
		await ScheduleExport.update();
		assert.deepEqual(ids().slice(0, 5), planned.slice(6, 11));

		// Still there after a restart
		const restarted = new RandomPlan.constructor();
		await restarted.ready;
		assert.deepEqual(restarted.getData(), RandomPlan.getData());
	});

	it('drops only what was removed or cannot play', async t => {
		await addRandom(['a', 'b', 'c', 'd'], 6 * HOUR);
		await RandomPlan.update(0);
		const [first, second, third, fourth] = ids();

		await RandomPlaylistDatabase.deleteVideos([second]);
		await RandomPlan.update(0);
		assert.deepEqual(ids().slice(0, 3), [first, third, fourth]);

		await VideoDatabase.deleteVideo(third, true);
		t.mock.method(VideoQueue, 'isVideoValid', async ({ id }) => id !== first);
		assert.equal((await VideoQueue.advanceQueue()).id, fourth);
	});

	it('drops a deleted video at once, without a search for another one', async t => {
		await addRandom(['a', 'b', 'c', 'd'], 6 * HOUR);
		await VideoQueue.add(await VideoDatabase.getVideo((await addVideo('now')).id));
		await RandomPlan.update(0);
		const [first, ...rest] = ids();
		const search = t.mock.method(VideoQueue, 'findFallback', async () => ({})).mock;
		VideoQueue.upNext = Promise.resolve({ video: { id: first } });
		Socket.playerSockets.add('player');

		assert.equal((await app.api('POST', `/api/videos/id/${first}/delete`, { force: true })).code, 200);
		assert.deepEqual(ids(), rest.filter(id => id !== first));
		assert.equal((await StreamInfo.getInfo()).next.title, `Title ${rest[0]}`);
		assert.equal((await ScheduleExport.run()).items[0].title, `Title ${rest[0]}`);
		assert.equal((await VideoQueue.advanceQueue()).id, rest[0]);
		assert.deepEqual([search.callCount(), VideoQueue.upNext], [0, null]);
	});

	it('shows the next 10 on the dashboard, live, and never with a player link or a path', async t => {
		await addRandom(Array.from({ length: 12 }, (_, i) => `v${i}`));
		const { data: { key } } = await app.api('POST', '/api/player-link');
		const connect = async auth => {
			const socket = io(app.baseUrl, { auth, transports: ['websocket'], forceNew: true });
			t.after(() => socket.close());
			const plans = [];
			socket.on('plan_update', plan => plans.push(plan));
			await new Promise((resolve, reject) => { socket.once('connect', resolve).once('connect_error', reject); });
			return { socket, plans };
		};
		const dashboard = await connect({ password: PASSWORD });
		const player = await connect({ playerKey: key });
		// A refill of the plan may send another one in between
		const nextPlan = async (act, isExpected = () => true) => {
			const plan = new Promise(resolve => { dashboard.socket.on('plan_update', update => { if (isExpected(update)) resolve(update); }); });
			await act();
			return plan;
		};
		const load = async () => (await app.api('GET', '/api/queue')).data.planned;
		assert.deepEqual(await load(), { count: 0, items: [] });

		const plan = await nextPlan(() => ScheduleExport.run());
		assert.deepEqual([plan.count, plan.items.map(({ id }) => id)], [24, ids().slice(0, 10)]);
		assert.deepEqual(Object.keys(plan.items[0]), ['id', 'title', 'length', 'thumbnail_url', 'game']);
		assert.deepEqual(await load(), plan);
		assert.equal((await fetch(`${app.baseUrl}/api/queue`, { headers: { cookie: `player_key=${key}` } })).status, 401);

		const [first, second] = plan.items;
		const afterDelete = await nextPlan(() => app.api('POST', `/api/videos/id/${first.id}/delete`, { force: true }));
		assert.equal(afterDelete.items[0].id, second.id);
		await nextPlan(() => VideoQueue.advanceQueue(), ({ items }) => items[0]?.id === plan.items[2].id);
		await nextPlan(() => setEnabled(false), ({ count, items }) => count === 0 && items.length === 0);
		assert.equal(await load(), undefined);
		assert.deepEqual(player.plans, []);
	});

	it('ends the search when nothing can play', async t => {
		await addRandom(['a', 'b']);
		t.mock.method(VideoQueue, 'isVideoValid', async () => false);
		assert.equal(await VideoQueue.advanceQueue(), false);
	});

	it('plans whole playlists, and starts over when the mode changes', async () => {
		await addRandom(['r']);
		const lists = { one: ['a1', 'a2', 'a3'], two: ['b1', 'b2', 'b3'] };
		for (const [title, videos] of Object.entries(lists)) {
			for (const id of videos) await addVideo(id);
			const { id } = await PlaylistDatabase.createPlaylist(title);
			await PlaylistVideoDatabase.addVideosToPlaylist(id, videos);
		}
		await RandomPlan.update(0);
		assert.deepEqual(new Set(ids()), new Set(['r']));

		Config.useEntireRandomPlaylist = true;
		await RandomPlan.update(0);
		const planned = ids();
		assert.equal(planned.length, 24);
		for (let i = 0; i < 24; i += 3) {
			const list = planned[i] === 'a1' ? lists.one : lists.two;
			assert.deepEqual(planned.slice(i, i + 3), list);
			assert.notEqual(planned[i], planned[i + 3]);
		}
		assert.equal((await VideoQueue.advanceQueue()).id, planned[0]);
		// The rest stays in the plan, so that queued videos can play in between
		assert.deepEqual(VideoQueue.getAll(), []);

		setEnabled(false);
		await ScheduleExport.update();
		assert.deepEqual(RandomPlan.getData(), RandomPlan.getDefaultData());
	});

	// Two queued videos, then one random video again and again. 60 of 600 seconds have passed.
	const startPlaying = async t => {
		t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-01T20:00:00Z') });
		t.mock.method(VideoQueue, 'prefetchUpcomingVideos', async () => {});
		t.mock.method(VideoQueue, 'isVideoValid', async () => true);
		await addRandom(['r'], 23 * HOUR);
		await addVideo('now', 600);
		await addVideo('yt', 0, { source_type: 'youtube', thumbnail_url: 'https://i.ytimg.com/a.jpg', file_path: '', channel: 'NASA', published_at: '2009-10-24T12:00:00.000Z' });
		await VideoQueue.add([await VideoDatabase.getVideo('now'), await VideoDatabase.getVideo('yt')]);
		Socket.playerSockets.add('player');
		report(60);
	};
	const report = (time, extra) => Socket.reportPlayback('player', { time, length: 600, isPlaying: true, playId: VideoQueue.getCurrentVideo().play_id, ...extra });

	it('writes the schedule without paths, and only when it has changed', async t => {
		await startPlaying(t);
		// The queue still has the old title and no original date
		await VideoDatabase.updateVideo('yt', { title: 'New title', recorded_at: '2006-03-14' });

		await ScheduleExport.update();
		const local = { game: 'Always On', channel: null, recorded_at: null, recorded_at_is_manual: false, published_at: null, url: null, thumbnail: null };
		const random = { ...local, title: 'Title r', length: 23 * HOUR, random: true };
		const online = {
			updated_at: '2027-01-01T20:00:00.000Z',
			current: { ...local, title: 'Title now', length: 600, starts_at: '2027-01-01T20:00:00.000Z', ends_at: '2027-01-01T20:09:00.000Z' },
			items: [
				{
					title: 'New title', game: 'Always On', length: null, channel: 'NASA', recorded_at: '2006-03-14', recorded_at_is_manual: true, published_at: '2009-10-24T12:00:00.000Z',
					url: 'https://youtu.be/yt', thumbnail: 'https://i.ytimg.com/a.jpg', starts_at: '2027-01-01T20:09:00.000Z', ends_at: '2027-01-01T20:09:00.000Z', random: false,
				},
				{ ...random, starts_at: '2027-01-01T20:09:00.000Z', ends_at: '2027-01-02T19:09:00.000Z' },
				{ ...random, starts_at: '2027-01-02T19:09:00.000Z', ends_at: '2027-01-03T18:09:00.000Z' },
			],
			ends_at: '2027-01-03T18:09:00.000Z',
			then: 'random',
		};
		assert.deepEqual(readFile(), online);

		// Paused for a moment, then for longer
		t.mock.timers.tick(14_000);
		await ScheduleExport.update();
		assert.deepEqual(readFile(), online);
		t.mock.timers.tick(6000);
		await ScheduleExport.update();
		assert.equal(readFile().current.ends_at, '2027-01-01T20:09:20.000Z');

		// A skip resets the time before the next video starts
		Socket.resetCurrentVideoTime();
		await ScheduleExport.update();
		assert.equal(readFile().current.ends_at, '2027-01-01T20:09:20.000Z');

		Socket.removePlayer('player');
		t.mock.timers.tick(6000);
		await ScheduleExport.update();
		const offline = readFile();
		assert.deepEqual([offline.current, offline.ends_at, offline.items[0].title, offline.items[0].starts_at], [null, null, 'New title', null]);
	});

	it('names the same current and next video as info.json', async t => {
		await startPlaying(t);
		const check = async (current, next) => {
			const [info, schedule] = [await StreamInfo.getInfo(), await ScheduleExport.run()];
			assert.deepEqual([info.current.title, info.next.title], [current, next]);

			for (const key of ['title', 'length', 'url', 'recorded_at', 'published_at', 'ends_at']) assert.equal(schedule.current[key], info.current[key], key);
			assert.equal(schedule.current.starts_at, info.current.started_at);
			for (const key of Object.keys(info.next).filter(name => name !== 'thumbnail')) assert.equal(schedule.items[0][key], info.next[key], key);
		};
		await check('Title now', 'Title yt');

		// A local video stands in while YouTube does not work
		await addVideo('stand-in', 300);
		report(100, { id: 'stand-in', length: 300 });
		await check('Title stand-in', 'Title yt');

		t.mock.timers.tick(60_000);
		await VideoQueue.remove(0);
		report(160);
		await check('Title now', 'Title r');
		await VideoQueue.advanceQueue();
		report(0, { length: 23 * HOUR });
		await check('Title r', 'Title r');
	});

	it('is available under the web address, with its key and both switches', async () => {
		await addRandom(['a']);
		Config.update('stream_info', { web_enabled: true, key: 'k' });
		const get = async key => {
			const res = await fetch(`${app.baseUrl}/api/stream-info/schedule${key ? `?key=${key}` : ''}`, { headers: { 'sec-fetch-site': 'cross-site' } });
			assert.equal(res.headers.get('access-control-allow-origin'), '*');
			return { code: res.status, body: await res.json() };
		};

		const { code, body } = await get('k');
		assert.equal(code, 200);
		assert.equal(body.items[0].title, 'Title a');
		assert.deepEqual(body, readFile());
		for (const key of [undefined, 'wrong']) assert.equal((await get(key)).code, 401);

		setEnabled(false);
		const off = await get('k');
		assert.equal(off.code, 404);
		assert.match(off.body.message, /schedule is turned off/);
		setEnabled(true);
		Config.update('stream_info', { web_enabled: false });
		assert.equal((await get('k')).code, 404);
	});

	it('keeps playing and tries again when the file cannot be written', async () => {
		await addRandom(['a']);
		fs.writeFileSync(PATHS.streamInfoDir, '');
		await ScheduleExport.update();
		fs.rmSync(PATHS.streamInfoDir);
		await ScheduleExport.update();
		assert.equal(readFile().items[0].title, 'Title a');
	});

	it('does nothing while it is turned off, and is turned on in the settings', async () => {
		setEnabled(false);
		await addRandom(['a']);
		await ScheduleExport.update();
		assert.equal(fs.existsSync(SCHEDULE_PATH), false);
		await VideoQueue.advanceQueue();
		assert.deepEqual(ids(), []);

		assert.equal((await app.api('POST', '/api/settings', { stream_info: { schedule_enabled: 'yes' } })).code, 400);
		assert.equal((await app.api('POST', '/api/settings', { stream_info: { schedule_enabled: true } })).code, 200);
		const { data } = await app.api('GET', '/api/settings');
		assert.deepEqual([data.stream_info.schedule_enabled, data.schedule_path], [true, SCHEDULE_PATH]);
	});
});
