import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-queue-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { default: PlaylistDatabase } = await import('../../src/db/PlaylistDatabase.js');
const { default: RandomPlaylistDatabase } = await import('../../src/db/RandomPlaylistDatabase.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: AbstractQueue } = await import('../../src/queue/AbstractQueue.js');
const { default: HistoryQueue } = await import('../../src/queue/HistoryQueue.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Config } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');
const { default: DownloadManager } = await import('../../src/utils/ytdl/DownloadManager.js');
const { default: ytdl } = await import('../../src/utils/ytdl/index.js');
const { default: PlaybackHealth } = await import('../../src/utils/ytdl/PlaybackHealth.js');

describe('Queues', () => {
	const originals = {};

	before(async () => {
		await HistoryQueue.ready;
		await VideoQueue.ready;

		originals.twitchUpdate = Twitch.updateChannelInformation;
		originals.youtubeUpdate = YouTube.updateTitle;
		originals.cleanStaleCache = DownloadManager.cleanStaleCache;
		originals.deleteDownloadedVideo = DownloadManager.deleteDownloadedVideo;
		originals.downloadVideo = DownloadManager.downloadVideo;
		originals.getVideoInfo = ytdl.getVideoInfo;
		originals.getDashMPD = ytdl.getDashMPD;
		originals.warmVideo = ytdl.warmVideo;
		originals.getRandomVideo = RandomPlaylistDatabase.getRandomVideo;
		originals.exists = RandomPlaylistDatabase.exists;

		Twitch.updateChannelInformation = async () => true;
		YouTube.updateTitle = async () => {};
		DownloadManager.cleanStaleCache = () => {};
		DownloadManager.deleteDownloadedVideo = () => {};
		DownloadManager.downloadVideo = async () => {};
		ytdl.getVideoInfo = async id => ({ videoDetails: { videoId: id, age_restricted: false } });
		ytdl.getDashMPD = async () => '<MPD/>';
		ytdl.warmVideo = async () => {};
		RandomPlaylistDatabase.getRandomVideo = async () => false;
	});

	beforeEach(async () => {
		PlaybackHealth.reset();
		Config.useRandomPlaylist = true;
		Config.useEntireRandomPlaylist = false;
		Config.youtubePlaybackMode = 'stream';
		VideoQueue.db.data.current_video = {};
		VideoQueue.db.data.items = [];
		VideoQueue.upNext = null;
		// An earlier random choice does not count, unless a test says so
		RandomPlaylistDatabase.exists = async () => false;
		await VideoQueue.db.write();
		await HistoryQueue.clear();
		ytdl.getVideoInfo = async id => ({ videoDetails: { videoId: id, age_restricted: false } });
		RandomPlaylistDatabase.getRandomVideo = async () => false;
	});

	after(async () => {
		Twitch.updateChannelInformation = originals.twitchUpdate;
		YouTube.updateTitle = originals.youtubeUpdate;
		DownloadManager.cleanStaleCache = originals.cleanStaleCache;
		DownloadManager.deleteDownloadedVideo = originals.deleteDownloadedVideo;
		DownloadManager.downloadVideo = originals.downloadVideo;
		ytdl.getVideoInfo = originals.getVideoInfo;
		ytdl.getDashMPD = originals.getDashMPD;
		ytdl.warmVideo = originals.warmVideo;
		RandomPlaylistDatabase.getRandomVideo = originals.getRandomVideo;
		RandomPlaylistDatabase.exists = originals.exists;
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('AbstractQueue', () => {
		it('supports add, addFirst, remove, move, clear, getAndAdvance, advanceQueue, and maxLength', async () => {
			const queue = new AbstractQueue(path.join(tmpDir, 'abstract.json'), 4);
			await queue.ready;

			assert.equal(await queue.move(0, 1), 'No items in the queue');
			assert.equal(await queue.getAndAdvance(), false);
			assert.equal(await queue.advanceQueue(), false);

			await queue.add([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
			assert.deepEqual(queue.getAll().map(i => i.id), ['a', 'b', 'c']);

			await queue.addFirst({ id: 'first' });
			assert.deepEqual(queue.getAll().map(i => i.id), ['first', 'a', 'b', 'c']);

			// maxLength=4 trims overflow
			await queue.add({ id: 'overflow' });
			assert.equal(queue.getAll().length, 4);
			assert.deepEqual(queue.getAll().map(i => i.id), ['first', 'a', 'b', 'c']);

			// move numeric, 'start', 'end', and same-index
			await queue.move(0, 'end');
			assert.deepEqual(queue.getAll().map(i => i.id), ['a', 'b', 'c', 'first']);
			await queue.move(3, 'start');
			assert.deepEqual(queue.getAll().map(i => i.id), ['first', 'a', 'b', 'c']);
			await queue.move(1, 2);
			assert.deepEqual(queue.getAll().map(i => i.id), ['first', 'b', 'a', 'c']);
			assert.equal(await queue.move(1, 1), 'index matches newIndex');

			assert.equal(await queue.remove(99), false);
			await queue.remove(1);
			assert.deepEqual(queue.getAll().map(i => i.id), ['first', 'a', 'c']);

			assert.deepEqual(await queue.getAndAdvance(), { id: 'first' });
			assert.deepEqual(await queue.advanceQueue(), { id: 'c' });
			assert.deepEqual(queue.getAll().map(i => i.id), ['c']);

			await queue.clear();
			assert.deepEqual(queue.getAll(), []);
		});

		it('ignores additions without a video', async () => {
			const queue = new AbstractQueue(path.join(tmpDir, 'falsy.json'));
			await queue.ready;

			for (const nothing of [false, undefined, [], [false]]) {
				await queue.add(nothing);
				await queue.addFirst(nothing);
				await HistoryQueue.addFirst(nothing);
			}
			await queue.add([{ id: 'a' }, false]);

			assert.deepEqual(queue.getAll(), [{ id: 'a' }]);
			assert.deepEqual(HistoryQueue.getAll(), []);
		});

		it('starts empty from a damaged file, keeps a copy of it, and saves again', async () => {
			const file = path.join(tmpDir, 'damaged.json');
			for (const content of ['', '\0\0\0', '{"items":[{"id":"a"', '[]', '{}', '5']) {
				fs.writeFileSync(file, content);
				const queue = new AbstractQueue(file);
				await queue.ready;

				assert.deepEqual(queue.getData(), { items: [] }, content);
				assert.equal(fs.readFileSync(`${file}.corrupt`, 'utf8'), content);

				await queue.add({ id: 'b' });
				assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { items: [{ id: 'b' }] });
			}
		});

		it('goes on from memory when saving fails, and saves everything once it works again', async t => {
			const file = path.join(tmpDir, 'full.json');
			const queue = new AbstractQueue(file);
			await queue.ready;
			const write = t.mock.method(queue.db, 'write', async () => { throw new Error('ENOSPC'); });

			await queue.add([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
			await queue.addFirst({ id: 'first' });
			await queue.move(0, 'end');
			await queue.remove(1);
			assert.deepEqual(await queue.getAndAdvance(), { id: 'a' });
			write.mock.restore();
			await queue.add({ id: 'e' });

			const ids = ['c', 'd', 'first', 'e'];
			assert.deepEqual(queue.getAll().map(item => item.id), ids);
			assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).items.map(item => item.id), ids);
		});

		it('keeps no copy of a file that is fine or missing', async () => {
			const file = path.join(tmpDir, 'fine.json');
			const queue = new AbstractQueue(file);
			await queue.ready;
			await queue.add({ id: 'a' });
			const reopened = new AbstractQueue(file);
			await reopened.ready;
			assert.deepEqual(reopened.getAll(), [{ id: 'a' }]);
			assert.equal(fs.existsSync(`${file}.corrupt`), false);
		});
	});

	describe('HistoryQueue', () => {
		it('caps history at 10 items and records played_at timestamp', async () => {
			assert.equal(HistoryQueue.maxLength, 10);
			for (let i = 1; i <= 15; i++) {
				await HistoryQueue.addFirst({ id: `h${i}` });
			}

			const items = HistoryQueue.getAll();
			assert.equal(items.length, 10);
			assert.equal(items[0].id, 'h15');
			assert.equal(items[9].id, 'h6');
			assert.equal(typeof items[0].played_at, 'string');
			assert.ok(items[0].played_at.length > 0);
		});
	});

	describe('VideoQueue', () => {
		it('auto-promotes first video to current_video when queue is empty', async () => {
			await VideoQueue.add({ id: 'v1', title: 'First', source_type: 'local' });
			assert.equal(VideoQueue.getCurrentVideo().id, 'v1');
			assert.equal(VideoQueue.getAll().length, 0);

			await VideoQueue.add({ id: 'v2', title: 'Second', source_type: 'local' });
			assert.equal(VideoQueue.getCurrentVideo().id, 'v1');
			assert.deepEqual(VideoQueue.getAll().map(v => v.id), ['v2']);
		});

		it('advances through queued items, skips age-restricted videos, and falls back to random playlist', async () => {
			ytdl.getVideoInfo = async id => ({
				videoDetails: { videoId: id, age_restricted: id === 'restricted' },
			});

			await VideoQueue.add([
				{ id: 'current', title: 'Current', source_type: 'local' },
				{ id: 'restricted', title: 'Restricted', source_type: 'youtube' },
				{ id: 'ok-next', title: 'OK Next', source_type: 'youtube' },
			]);

			const next = await VideoQueue.advanceQueue();
			assert.equal(next.id, 'ok-next');
			assert.equal(VideoQueue.getCurrentVideo().id, 'ok-next');

			// Empty queue falls back to RandomPlaylistDatabase.getRandomVideo
			RandomPlaylistDatabase.getRandomVideo = async () => ({
				id: 'rand-1',
				title: 'Random Pick',
				source_type: 'local',
			});
			const randomNext = await VideoQueue.advanceQueue();
			assert.equal(randomNext.id, 'rand-1');
			assert.equal(VideoQueue.getCurrentVideo().id, 'rand-1');

			// Random playlist disabled returns false
			Config.useRandomPlaylist = false;
			assert.equal(await VideoQueue.advanceQueue(), false);
		});

		it('advances once when several players ask for the next video', async () => {
			// Same id every time, as with a one-video random playlist
			RandomPlaylistDatabase.getRandomVideo = async () => ({ id: 'rand', title: 'Random', source_type: 'local' });
			await VideoQueue.add({ id: 'rand', title: 'Random', source_type: 'local' });
			const { play_id: playId } = VideoQueue.getCurrentVideo();

			const [first, second] = await Promise.all([
				VideoQueue.advanceQueue(playId),
				VideoQueue.advanceQueue(playId),
			]);
			const late = await VideoQueue.advanceQueue(playId);

			assert.equal(HistoryQueue.getAll().length, 2);
			assert.notEqual(first.play_id, playId);
			assert.equal(second.play_id, first.play_id);
			assert.equal(late.play_id, first.play_id);

			await VideoQueue.advanceQueue(first.play_id);
			assert.equal(HistoryQueue.getAll().length, 3);
		});

		it('isVideoValid handles local videos, age restrictions, bot-check, and generic lookup errors', async () => {
			let ytdlCalls = 0;
			ytdl.getVideoInfo = async () => {
				ytdlCalls++;
				return { videoDetails: { age_restricted: false } };
			};

			assert.equal(await VideoQueue.isVideoValid({ id: 'local-1', source_type: 'local' }), true);
			assert.equal(ytdlCalls, 0);

			ytdl.getVideoInfo = async () => ({ videoDetails: { age_restricted: true } });
			assert.equal(await VideoQueue.isVideoValid({ id: 'yt-age', source_type: 'youtube' }), false);

			// Bot check still returns true so queue is never drained, and records bot_check health
			ytdl.getVideoInfo = async () => {
				throw new Error('Sign in to confirm you’re not a bot');
			};
			assert.equal(await VideoQueue.isVideoValid({ id: 'yt-bot', source_type: 'youtube' }), true);
			assert.equal(PlaybackHealth.state, 'bot_check');

			// Generic error also returns true and increments failure counter
			PlaybackHealth.reset();
			ytdl.getVideoInfo = async () => {
				throw new Error('temporary network hiccup');
			};
			assert.equal(await VideoQueue.isVideoValid({ id: 'yt-err', source_type: 'youtube' }), true);
			assert.equal(PlaybackHealth.failures, 1);
			assert.match(PlaybackHealth.lastError, /temporary network hiccup/);
		});

		it('removes what v2.4.1 saved for an empty playlist', async () => {
			const load = async data => {
				fs.writeFileSync(PATHS.queue, JSON.stringify(data));
				const queue = new VideoQueue.constructor();
				await queue.ready;
				return queue.getData();
			};
			const video = { id: 'a', play_id: 'p' };
			assert.deepEqual(await load({ current_video: { play_id: 'x' }, items: [false, video, null, {}] }), { current_video: {}, items: [video] });
			assert.deepEqual(await load({ current_video: null, items: [] }), { current_video: {}, items: [] });
			assert.deepEqual(await load({ current_video: video, items: [] }), { current_video: video, items: [] });
		});

		it('stays idle when nothing is added', async () => {
			for (const nothing of [false, []]) {
				await VideoQueue.add(nothing);
				assert.deepEqual(VideoQueue.getData(), { current_video: {}, items: [] });
			}
			assert.deepEqual(HistoryQueue.getAll(), []);
		});

		describe('with unplayable videos', () => {
			let lookups;
			let playable;

			beforeEach(() => {
				lookups = [];
				playable = [];
				ytdl.getVideoInfo = async id => {
					lookups.push(id);
					// Counts as playable and so ends a search that would otherwise block this process for good
					if (lookups.length > 100) throw new Error('endless search');
					return { videoDetails: { age_restricted: !playable.includes(id) } };
				};
			});

			const video = id => ({ id, title: id, source_type: 'youtube' });
			const setRandomPlaylist = (t, ids) => {
				let picks = 0;
				RandomPlaylistDatabase.getRandomVideo = async () => video(ids[picks++ % ids.length]);
				RandomPlaylistDatabase.getShuffledIDs = async () => ids;
				t.after(() => { delete RandomPlaylistDatabase.getShuffledIDs; });
				t.mock.method(VideoDatabase, 'getVideo', async id => video(id));
			};
			const setPlaylists = (t, playlists) => {
				Config.useEntireRandomPlaylist = true;
				const ids = Object.keys(playlists);
				t.mock.method(PlaylistDatabase, 'getAllPlaylists', async () => ids.map(id => ({ id })));
				PlaylistDatabase.getShuffledIDs = async () => ids;
				t.after(() => { delete PlaylistDatabase.getShuffledIDs; });
				return t.mock.method(PlaylistDatabase, 'getPlaylistWithVideosAndGames', async id => ({
					videos: playlists[id].map(videoId => ({ id: videoId })),
					videoInfo: Object.fromEntries(playlists[id].map(videoId => [videoId, video(videoId)])),
					gameInfo: {},
				}));
			};

			it('gives up on a random playlist after trying each video once, and finds a later one', async t => {
				setRandomPlaylist(t, ['x1', 'x2', 'x3']);
				await VideoQueue.add({ id: 'old', source_type: 'local' });
				await VideoQueue.getUpcomingVideos();
				lookups = [];

				assert.equal(await VideoQueue.advanceQueue(), false);
				assert.deepEqual(lookups.sort(), ['x1', 'x2', 'x3']);

				playable = ['x3'];
				assert.equal((await VideoQueue.advanceQueue()).id, 'x3');
			});

			it('drops unplayable queue items for good', async () => {
				Config.useRandomPlaylist = false;
				await VideoQueue.add({ id: 'old', source_type: 'local' });
				await VideoQueue.add([video('x1'), video('x1'), video('x2')]);
				lookups = [];

				assert.equal(await VideoQueue.advanceQueue(), false);
				assert.deepEqual(VideoQueue.getAll(), []);
				assert.equal(VideoQueue.getCurrentVideo().id, 'old');
			});

			it('tries each playlist once when a whole random playlist is queued', async t => {
				const { mock } = setPlaylists(t, { 1: ['x1', 'x2'], 2: ['x2', 'x3'] });

				assert.equal(await VideoQueue.advanceQueue(), false);
				assert.equal(mock.callCount(), 2);
				assert.deepEqual(lookups, ['x1', 'x2', 'x3']);
				assert.deepEqual(VideoQueue.getAll(), []);

				playable = ['x3', 'x2'];
				assert.equal((await VideoQueue.advanceQueue()).id, 'x2');
			});

			it('starts a whole random playlist at its first video and skips empty playlists', async t => {
				playable = ['v1', 'v2', 'v3'];
				setPlaylists(t, { 1: [], 2: ['v1', 'v2', 'v3'] });
				const prefetches = t.mock.method(VideoQueue, 'prefetchUpcomingVideos', async () => {}).mock;

				assert.equal((await VideoQueue.advanceQueue()).id, 'v1');
				assert.deepEqual(VideoQueue.getAll().map(item => item.id), ['v2', 'v3']);
				assert.deepEqual(HistoryQueue.getAll().map(item => item.id), ['v1']);
				assert.equal(prefetches.callCount(), 1);
			});
		});

		describe('preparing the next video', () => {
			const video = id => ({ id, title: id, source_type: 'youtube' });
			let warmed;

			beforeEach(t => {
				warmed = [];
				t.mock.method(ytdl, 'warmVideo', async id => { warmed.push(id); });
				t.mock.method(VideoDatabase, 'getVideo', async id => ({ ...video(id), title: `fresh ${id}` }));
				RandomPlaylistDatabase.exists = async () => true;
			});

			const hasWarmed = async id => {
				for (let i = 0; i < 100 && !warmed.includes(id); i++) await nextTurn();
				assert.ok(warmed.includes(id), `${id} was not prepared, only ${warmed}`);
			};

			it('chooses the random video ahead, prepares it and then plays exactly that one', async () => {
				const picks = ['a', 'b', 'c', 'd', 'e', 'f'];
				RandomPlaylistDatabase.getRandomVideo = async () => video(picks.shift());
				await VideoQueue.add(video('current'));

				await hasWarmed('a');
				const next = await VideoQueue.advanceQueue();
				assert.equal(next.id, 'a');
				assert.equal(next.title, 'fresh a');
				await hasWarmed('b');

				// Taken off the random playlist in the meantime
				RandomPlaylistDatabase.exists = async () => false;
				assert.equal((await VideoQueue.advanceQueue()).id, 'c');
			});

			it('prefers a queued video, and drops the choice when random videos are turned off', async () => {
				RandomPlaylistDatabase.getRandomVideo = async () => video('a');
				await VideoQueue.add(video('current'));
				await hasWarmed('a');

				await VideoQueue.add(video('queued'));
				await hasWarmed('queued');
				assert.equal((await VideoQueue.advanceQueue()).id, 'queued');

				Config.useRandomPlaylist = false;
				assert.equal(await VideoQueue.advanceQueue(), false);
			});

			it('chooses a whole random playlist ahead', async t => {
				Config.useEntireRandomPlaylist = true;
				const playlists = { 1: ['a1', 'a2'], 2: ['b1', 'b2'] };
				let order = [2, 1];
				PlaylistDatabase.getShuffledIDs = async () => order;
				t.after(() => { delete PlaylistDatabase.getShuffledIDs; });
				t.mock.method(PlaylistDatabase, 'getPlaylistWithVideosAndGames', async id => ({
					videos: playlists[id].map(videoId => ({ id: videoId })),
					videoInfo: Object.fromEntries(playlists[id].map(videoId => [videoId, video(videoId)])),
					gameInfo: {},
				}));
				await VideoQueue.add(video('current'));
				await hasWarmed('b1');

				order = [1, 2];
				assert.equal((await VideoQueue.advanceQueue()).id, 'b1');
				assert.deepEqual(VideoQueue.getAll().map(item => item.id), ['b2']);
			});

			it('prepares whatever comes next after moving and removing videos', async () => {
				await VideoQueue.add([video('current'), video('a'), video('b'), video('c')]);
				await hasWarmed('a');
				await VideoQueue.move(1, 0);
				await hasWarmed('b');
				await VideoQueue.remove(0);
				warmed = [];
				await VideoQueue.remove(0);
				await hasWarmed('c');
				RandomPlaylistDatabase.getRandomVideo = async () => video('random');
				await VideoQueue.clear();
				await hasWarmed('random');
			});
		});

		it('starts one video when additions and players come at the same time', async () => {
			const video = id => ({ id, title: id, source_type: 'local' });
			const [, first] = await Promise.all([
				VideoQueue.add(video('a')),
				VideoQueue.advanceQueue(),
				VideoQueue.add(video('b')),
				VideoQueue.add(video('c')),
			]);

			assert.equal(first.id, 'a');
			assert.deepEqual(HistoryQueue.getAll().map(item => item.id), ['a']);
			assert.equal(VideoQueue.getCurrentVideo().play_id, first.play_id);
			assert.deepEqual(VideoQueue.getAll().map(item => item.id), ['b', 'c']);
		});

		it('plays a video that is added while a search for one comes to nothing', async () => {
			let finishSearch;
			RandomPlaylistDatabase.getRandomVideo = () => new Promise(resolve => { finishSearch = resolve; });
			const search = VideoQueue.advanceQueue();
			while (!finishSearch) await nextTurn();

			const added = VideoQueue.add({ id: 'a', source_type: 'local' });
			await nextTurn();
			finishSearch(false);
			await Promise.all([search, added]);

			assert.equal(VideoQueue.getCurrentVideo().id, 'a');
			assert.deepEqual(HistoryQueue.getAll().map(item => item.id), ['a']);
		});

		it('keeps the download of a video that plays again or comes up, and deletes it otherwise', async t => {
			DownloadManager.cleanStaleCache = originals.cleanStaleCache;
			DownloadManager.deleteDownloadedVideo = originals.deleteDownloadedVideo;
			t.after(() => {
				DownloadManager.cleanStaleCache = () => {};
				DownloadManager.deleteDownloadedVideo = () => {};
			});
			const file = path.join(PATHS.cacheDownloadsDir, 'aaaaaaaaaaa.mp4');
			fs.writeFileSync(file, 'x');
			const [a, b] = ['aaaaaaaaaaa', 'bbbbbbbbbbb'].map(id => ({ id, title: id, source_type: 'youtube' }));

			await VideoQueue.add([a, a, b, a, b, b]);
			for (const kept of [true, true, true, false]) {
				await VideoQueue.advanceQueue();
				assert.equal(fs.existsSync(file), kept, `after ${5 - VideoQueue.getAll().length} skips`);
			}
		});

		it('plays every queued video while the disk is full', async t => {
			const video = id => ({ id, title: id, source_type: 'local' });
			await VideoQueue.add(['a', 'b', 'c'].map(video));
			for (const queue of [VideoQueue, HistoryQueue]) t.mock.method(queue.db, 'write', async () => { throw new Error('ENOSPC'); });

			for (const id of ['b', 'c']) {
				const { play_id: playId } = VideoQueue.getCurrentVideo();
				assert.equal((await VideoQueue.advanceQueue(playId)).id, id);
			}
			assert.deepEqual(HistoryQueue.getAll().map(item => item.id), ['c', 'b', 'a']);
		});

		it('keeps the download of a video that is still being checked', async t => {
			DownloadManager.cleanStaleCache = originals.cleanStaleCache;
			t.after(() => { DownloadManager.cleanStaleCache = () => {}; });
			const file = path.join(PATHS.cacheDownloadsDir, 'checked-_id.mp4');
			await VideoQueue.add({ id: 'now', source_type: 'local' });
			await VideoQueue.add({ id: 'checked-_id', title: 'Next', source_type: 'youtube' });
			fs.writeFileSync(file, 'x');

			let finishCheck;
			ytdl.getVideoInfo = () => new Promise(resolve => { finishCheck = resolve; });
			const next = VideoQueue.advanceQueue();
			// Once while the shortened queue is being saved, once during the lookup
			await VideoQueue.prefetchUpcomingVideos();
			while (!finishCheck) await nextTurn();
			await VideoQueue.add({ id: 'later', source_type: 'local' });
			finishCheck({ videoDetails: {} });

			assert.equal((await next).id, 'checked-_id');
			assert.equal(fs.existsSync(file), true);
			assert.equal(VideoQueue.candidate, null);
		});

		it('sends channel updates one at a time, skips outdated ones, and keeps the services apart', async t => {
			const requests = [];
			t.mock.method(Twitch, 'updateChannelInformation', ({ title }) => new Promise((resolve, reject) => { requests.push({ title, resolve, reject }); }));
			const youtube = t.mock.method(YouTube, 'updateTitle', async () => {}).mock;

			for (const title of ['one', 'two', 'three']) {
				VideoQueue.updateChannelInformation({ title });
				await nextTurn();
			}
			assert.deepEqual(requests.map(request => request.title), ['one']);
			assert.deepEqual(youtube.calls.map(call => call.arguments[0]), ['one', 'two', 'three']);

			// A failed update does not hold up the next one
			requests[0].reject(new Error('timeout'));
			await nextTurn();
			assert.deepEqual(requests.map(request => request.title), ['one', 'three']);

			requests[1].resolve();
			await nextTurn();
			VideoQueue.updateChannelInformation({ title: 'four' });
			assert.equal(requests.at(-1).title, 'four');
			requests.at(-1).resolve();
			await nextTurn();
		});
	});
});
