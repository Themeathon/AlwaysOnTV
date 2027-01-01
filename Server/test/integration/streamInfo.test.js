import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

import { startApp } from '../helpers/app.js';

const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: HistoryQueue } = await import('../../src/queue/HistoryQueue.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Socket } = await import('../../src/Socket.js');
const { default: Config } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: StreamInfo } = await import('../../src/utils/StreamInfo.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');

const YOUTUBE_ID = 'dQw4w9WgXcQ';
const PLAYER = 'player-1';
const file = name => path.join(PATHS.streamInfoDir, name);
const read = name => fs.readFileSync(file(name), 'utf8');

describe('stream info', () => {
	let app;
	let defaults;

	before(async () => {
		app = await startApp();
		defaults = structuredClone(Config.data.stream_info);
		await VideoDatabase.createVideo({ id: YOUTUBE_ID, title: 'My best run', gameId: '27284', thumbnail_url: 'https://example.com/a.jpg', length: 3753, source_type: 'youtube', file_path: '', published_at: '2009-10-24T12:00:00.000Z', channel: 'Rick Astley' });
		await VideoDatabase.createVideo({ id: 'local-1', title: 'Local', gameId: '499973', thumbnail_url: '', length: 0, source_type: 'local', file_path: '/home/someone/Local.mp4' });
	});

	// The queue holds an old copy of the title, and the path of the local file
	const play = (time = 724, extra = {}) => Socket.reportPlayback(PLAYER, { time, length: 3753, isPlaying: true, playId: 'play-1', ...extra });
	beforeEach(() => {
		Config.data.stream_info = { ...structuredClone(defaults), files_enabled: true };
		VideoQueue.db.data.current_video = { id: YOUTUBE_ID, title: 'Old title', play_id: 'play-1', source_type: 'youtube' };
		VideoQueue.db.data.items = [{ id: 'local-1', title: 'Local', length: 15_600, source_type: 'local', file_path: '/home/someone/Local.mp4' }];
		HistoryQueue.db.data.items = [
			{ id: YOUTUBE_ID, played_at: 'Fri, 01 Jan 2027 20:42:00 GMT' },
			{ id: 'deleted', title: 'Deleted since', played_at: 'Fri, 01 Jan 2027 19:42:00 GMT', file_path: '/home/someone/x.mp4' },
		];
		Socket.playerSockets.add(PLAYER);
		Socket.playback = null;
		play();
	});

	afterEach(() => {
		StreamInfo.written.clear();
		StreamInfo.endsAt = 0;
		fs.rmSync(PATHS.streamInfoDir, { recursive: true, force: true });
	});

	after(() => app.stop());

	it('reads the videos from the database and never shows a file path', async () => {
		const info = await StreamInfo.getInfo();
		assert.equal(info.state, 'playing');
		const { ends_at, ...current } = info.current;
		assert.ok(Math.abs(Date.parse(ends_at) - Date.now() - 3029_000) < 5000);
		assert.deepEqual(current, {
			title: 'My best run', game: 'Retro', length: 3753, channel: 'Rick Astley',
			recorded_at: '2009-10-24', recorded_at_is_manual: false, published_at: '2009-10-24T12:00:00.000Z',
			url: `https://youtu.be/${YOUTUBE_ID}`, thumbnail: 'https://example.com/a.jpg',
			elapsed: 724, remaining: 3029, started_at: '2027-01-01T20:42:00.000Z',
		});
		assert.deepEqual([info.next.title, info.next.length, info.next.url, info.next.starts_at], ['Local', null, null, ends_at]);
		assert.equal(info.previous.title, 'Deleted since');
		assert.deepEqual(info.queue, { count: 1, length: 15_600 });
		assert.doesNotMatch(JSON.stringify(info), /someone/);
	});

	it('shows the original date entered by hand first', async () => {
		const update = body => app.api('POST', `/api/videos/id/${YOUTUBE_ID}`, body);
		assert.equal((await update({ recorded_at: '2016-03-14' })).code, 200);
		const { current } = await StreamInfo.getInfo();
		assert.deepEqual([current.recorded_at, current.recorded_at_is_manual], ['2016-03-14', true]);
		assert.equal(StreamInfo.getTexts(await StreamInfo.getInfo()).recorded, '14 Mar 2016');
		assert.equal(current.title, 'My best run');

		for (const recorded_at of ['2016-02-31', '14.03.2016', '2016-03-14T10:00:00Z', '', 5]) assert.equal((await update({ recorded_at })).code, 400);
		assert.equal((await update({ recorded_at: null })).code, 200);
		assert.equal((await StreamInfo.getInfo()).current.recorded_at, '2009-10-24');
	});

	it('writes one text per file, with the template and the chosen clock', async () => {
		Config.data.formats.clock = '12h';
		Object.assign(Config.data.stream_info, { template: '{{videoTitle}} · {{ remaining }} left {{typo}} {{constructor}}' });
		await StreamInfo.update();
		assert.deepEqual(['title', 'game', 'length', 'elapsed', 'remaining', 'queue-count', 'queue-length', 'published', 'now-playing'].map(name => read(`${name}.txt`)), [
			'My best run', 'Retro', '1:02:33', '12:04', '50:29', '1', '4 h 20 min', '24 Oct 2009', 'My best run · 50:29 left {{typo}} {{constructor}}',
		]);
		assert.match(read('on-air-since.txt'), /^\d{1,2}:42 [AP]M$/);
		assert.equal(JSON.parse(read('info.json')).current.title, 'My best run');
		assert.deepEqual(fs.readdirSync(PATHS.streamInfoDir).filter(name => name.endsWith('.tmp')), []);

		Config.data.formats.clock = '24h';
		await StreamInfo.update();
		assert.match(read('on-air-since.txt'), /^\d\d:42$/);
	});

	it('explains every value in the guide', () => {
		const guide = fs.readFileSync(path.join(import.meta.dirname, '../../../docs/src/integrations/stream-info.md'), 'utf8');
		const names = [...guide.matchAll(/^\| `([\w-]+)` \|/gm)].map(([, name]) => name);
		assert.deepEqual(names, Object.keys(StreamInfo.getTexts({})));
	});

	it('uses the chosen formats in the texts, and never in the JSON', async () => {
		const standard = { ...Config.data.formats };
		const choose = formats => app.api('POST', '/api/settings', { formats });
		const texts = async () => StreamInfo.getTexts(await StreamInfo.getInfo());
		const info = async () => JSON.stringify((await StreamInfo.getInfo()).current);
		try {
			const json = await info();
			for (const [date, text] of [
				['D MMM YYYY', '24 Oct 2009'], ['MMM D, YYYY', 'Oct 24, 2009'], ['DD/MM/YYYY', '24/10/2009'],
				['MM/DD/YYYY', '10/24/2009'], ['DD.MM.YYYY', '24.10.2009'], ['YYYY-MM-DD', '2009-10-24'],
			]) {
				assert.equal((await choose({ date, clock: '12h' })).code, 200);
				assert.equal((await texts()).recorded, text);
			}
			assert.equal(await info(), json);
			for (const wrong of [{ date: 'YYYY' }, { clock: '24' }, { week_start: 2 }, { week_start: '1' }, { other: 1 }]) assert.equal((await choose(wrong)).code, 400);

			// Edited by hand
			Object.assign(Config.data.formats, { date: 'nonsense', clock: 24 });
			assert.equal((await texts()).recorded, '24 Oct 2009');
			assert.match((await texts())['on-air-since'], /^\d\d:42$/);
		} finally {
			Config.data.formats = standard;
		}
	});

	it('only writes what has changed, and tries a failed file again', async t => {
		await StreamInfo.update();
		fs.rmSync(file('title.txt'));
		play(725);
		const rename = fs.renameSync;
		const { mock } = t.mock.method(fs, 'renameSync', (from, to) => {
			if (to.endsWith('elapsed.txt')) throw new Error('EPERM');
			rename(from, to);
		});
		await StreamInfo.update();
		assert.equal(fs.existsSync(file('title.txt')), false);
		assert.deepEqual([read('elapsed.txt'), read('remaining.txt')], ['12:04', '50:28']);

		mock.restore();
		await StreamInfo.update();
		assert.equal(read('elapsed.txt'), '12:05');
	});

	it('empties the files when the last player is gone, but not during a reload, and when it is turned off', async () => {
		await StreamInfo.update();
		Socket.removePlayer(PLAYER);
		await StreamInfo.update();
		assert.equal(read('title.txt'), 'My best run');
		Socket.playersLeftAt -= 6000;
		await StreamInfo.update();
		assert.deepEqual([read('title.txt'), read('now-playing.txt'), JSON.parse(read('info.json')).state], ['', '', 'offline']);

		Socket.playerSockets.add(PLAYER);
		await StreamInfo.update();
		assert.equal(read('title.txt'), 'My best run');
		Config.data.stream_info.files_enabled = false;
		await StreamInfo.update();
		assert.equal(read('title.txt'), '');
		fs.rmSync(PATHS.streamInfoDir, { recursive: true });
		await StreamInfo.update();
		assert.equal(fs.existsSync(PATHS.streamInfoDir), false);
	});

	it('shows the stand-in video until the normal one is back or someone skips', async () => {
		const titleAndTime = async () => { const { current } = await StreamInfo.getInfo(); return [current.title, current.elapsed]; };
		play(5, { id: 'local-1', length: 60 });
		assert.deepEqual(await titleAndTime(), ['Local', 5]);

		// Another browser window must not take over, but the player in OBS does
		Socket.reportPlayback('player-2', { time: 9, length: 3753, isPlaying: true, playId: 'play-1' });
		assert.deepEqual(await titleAndTime(), ['Local', 5]);
		Socket.reportPlayback('player-2', { time: 9, length: 3753, isPlaying: true, playId: 'play-1', isObs: true });
		assert.deepEqual(await titleAndTime(), ['My best run', 9]);

		Socket.playback = null;
		play(5, { id: 'local-1', length: 60 });
		VideoQueue.db.data.current_video = { id: YOUTUBE_ID, play_id: 'play-2' };
		assert.deepEqual(await titleAndTime(), ['My best run', 0]);
		play(6, { id: 'local-1', length: 60 });
		assert.deepEqual(await titleAndTime(), ['My best run', 0]);
	});

	it('never starts or searches for a video', async t => {
		const advance = t.mock.method(VideoQueue, 'advanceQueue', async () => false);
		const search = t.mock.method(VideoQueue, 'findFallback', async () => ({}));
		t.after(() => { VideoQueue.upNext = null; });
		VideoQueue.db.data.items = [];
		assert.equal((await StreamInfo.getInfo()).next, null);
		VideoQueue.upNext = new Promise(() => {});
		assert.equal((await StreamInfo.getInfo()).next, null);
		VideoQueue.upNext = Promise.resolve({ video: { id: 'local-1' } });
		assert.equal((await StreamInfo.getInfo()).next.title, 'Local');
		VideoQueue.db.data.current_video = {};
		assert.equal((await StreamInfo.getInfo()).state, 'offline');
		assert.equal(advance.mock.callCount() + search.mock.callCount(), 0);
	});

	it('shows another next video once the one that was next is deleted', async t => {
		t.after(() => { VideoQueue.upNext = null; });
		for (const id of ['gone-1', 'gone-2']) await VideoDatabase.createVideo({ id, title: id, gameId: '499973', thumbnail_url: '', length: 5, source_type: 'local', file_path: '' });
		const remove = id => app.api('POST', `/api/videos/id/${id}/delete`, { force: true });
		const next = async () => { const { next: video, queue } = await StreamInfo.getInfo(); return [video?.title, queue.count]; };

		VideoQueue.db.data.items.unshift({ id: 'gone-1', title: 'gone-1', source_type: 'local' });
		assert.deepEqual(await next(), ['gone-1', 2]);
		assert.equal((await remove('gone-1')).code, 200);
		assert.deepEqual(await next(), ['Local', 1]);

		// With an empty queue, the random video that was chosen ahead is next
		VideoQueue.db.data.items = [];
		VideoQueue.upNext = Promise.resolve({ video: { id: 'gone-2', title: 'gone-2' } });
		t.mock.method(VideoQueue, 'findFallback', async () => ({ video: { id: 'local-1' } }));
		assert.deepEqual(await next(), ['gone-2', 0]);
		assert.equal((await remove('gone-2')).code, 200);
		assert.deepEqual(await next(), ['Local', 0]);
	});

	it('fills in the date of a YouTube video before it plays, once', async t => {
		await VideoDatabase.createVideo({ id: 'imported001', title: 'Imported', gameId: '499973', thumbnail_url: '', length: 5, source_type: 'youtube', file_path: '' });
		const lookUp = async publishedAt => {
			t.mock.method(YTDL, 'getVideoInfo', async () => ({ videoDetails: { publishedAt, channel: 'NASA' } }));
			assert.equal(await VideoQueue.isVideoValid({ id: 'imported001', source_type: 'youtube' }), true);
			const { published_at, channel } = await VideoDatabase.getVideo('imported001');
			return [published_at, channel];
		};
		assert.deepEqual(await lookUp('2018-12-28T18:41:41.000Z'), ['2018-12-28T18:41:41.000Z', 'NASA']);
		assert.deepEqual(await lookUp('2020-01-01T00:00:00.000Z'), ['2018-12-28T18:41:41.000Z', 'NASA']);
	});

	describe('web address', () => {
		const get = (route, key) => fetch(`${app.baseUrl}/api/stream-info${route}${key === undefined ? '' : `?key=${key}`}`, { headers: { 'sec-fetch-site': 'cross-site' } });

		it('needs to be turned on and its own key, also without a password', async () => {
			Config.data.stream_info.key = '';
			assert.equal((await get('', '')).status, 404);
			const { code, message } = await app.api('POST', '/api/settings', { stream_info: { web_enabled: true } });
			assert.equal(code, 200, message);
			const { key } = Config.data.stream_info;
			assert.equal(key.length, 32);

			Config.passwordEnabled = false;
			try {
				for (const wrong of [undefined, '', 'wrong', `${key}&key=${key}`]) assert.equal((await get('', wrong)).status, 401);
			} finally {
				Config.passwordEnabled = true;
			}
			assert.equal((await fetch(`${app.baseUrl}/api/settings?key=${key}`)).status, 401);

			const res = await get('', key);
			assert.equal(res.headers.get('access-control-allow-origin'), '*');
			assert.equal((await res.json()).current.title, 'My best run');

			assert.equal((await fetch(`${app.baseUrl}/api/stream-info/key?key=${key}`, { method: 'POST' })).status, 401);
			const renewed = await app.api('POST', '/api/stream-info/key');
			assert.equal((await get('', key)).status, 401);
			assert.equal((await get('', renewed.data.key)).status, 200);

			// Saving again keeps the address
			await app.api('POST', '/api/settings', { stream_info: { web_enabled: true } });
			assert.equal(Config.data.stream_info.key, renewed.data.key);
			assert.equal((await app.api('POST', '/api/settings', { stream_info: { key: 'mine' } })).code, 400);
		});

		it('answers bots with plain text below 400 characters', async () => {
			Object.assign(Config.data.stream_info, { web_enabled: true, key: 'k', template: 'é'.repeat(300) + '{{title}}'.repeat(20) });
			const title = await get('/title', 'k');
			assert.equal(title.headers.get('content-type'), 'text/plain; charset=utf-8');
			assert.equal(await title.text(), 'My best run');
			assert.equal((await (await get('/now-playing', 'k')).text()).length, 399);
			for (const name of ['nope', 'constructor']) assert.equal((await get(`/${name}`, 'k')).status, 404);

			VideoQueue.db.data.current_video = {};
			const empty = await get('/title', 'k');
			assert.deepEqual([empty.status, await empty.text()], [200, '']);
		});
	});
});
