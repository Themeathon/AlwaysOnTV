import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-queue-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { default: RandomPlaylistDatabase } = await import('../../src/db/RandomPlaylistDatabase.js');
const { default: AbstractQueue } = await import('../../src/queue/AbstractQueue.js');
const { default: HistoryQueue } = await import('../../src/queue/HistoryQueue.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Config } = await import('../../src/utils/Config.js');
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
			let picks = 0;
			// Same id every time, as with a one-video random playlist
			RandomPlaylistDatabase.getRandomVideo = async () => {
				picks++;
				return { id: 'rand', title: 'Random', source_type: 'local' };
			};
			await VideoQueue.add({ id: 'rand', title: 'Random', source_type: 'local' });
			const { play_id: playId } = VideoQueue.getCurrentVideo();

			const [first, second] = await Promise.all([
				VideoQueue.advanceQueue(playId),
				VideoQueue.advanceQueue(playId),
			]);
			const late = await VideoQueue.advanceQueue(playId);

			assert.equal(picks, 1);
			assert.notEqual(first.play_id, playId);
			assert.equal(second.play_id, first.play_id);
			assert.equal(late.play_id, first.play_id);

			await VideoQueue.advanceQueue(first.play_id);
			assert.equal(picks, 2);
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
	});
});
