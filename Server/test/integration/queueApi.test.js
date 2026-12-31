import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PASSWORD, startApp, tmpDir } from '../helpers/app.js';

const { default: PlaylistDatabase } = await import('../../src/db/PlaylistDatabase.js');
const { default: PlaylistVideoDatabase } = await import('../../src/db/PlaylistVideoDatabase.js');
const { default: RandomPlaylistDatabase } = await import('../../src/db/RandomPlaylistDatabase.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Config } = await import('../../src/utils/Config.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');

const MAIN = fileURLToPath(new URL('../../src/main.js', import.meta.url));

describe('queue endpoints', () => {
	let app;
	let empty;
	let full;
	let restricted;
	let lookups;
	const playing = { id: 'playing', title: 'Playing', source_type: 'local', play_id: 'p' };
	const ids = () => VideoQueue.getAll().map(video => video.id);

	before(async () => {
		app = await startApp();
		YTDL.getVideoInfo = async id => {
			// Ends an endless search, which would block this process for good
			if (++lookups > 100) throw new Error('endless search');
			return { videoDetails: { age_restricted: restricted.has(id) } };
		};
		YTDL.getDashMPD = async () => '<MPD/>';
		YTDL.warmVideo = async () => {};

		for (const id of ['a', 'b', 'c']) {
			await VideoDatabase.createVideo({ id, title: id, gameId: '499973', thumbnail_url: '', length: 1, source_type: 'youtube', file_path: '' });
		}
		empty = (await PlaylistDatabase.createPlaylist('Empty')).id;
		full = (await PlaylistDatabase.createPlaylist('Full')).id;
		await PlaylistVideoDatabase.addVideosToPlaylist(full, ['a', 'b']);
	});

	beforeEach(async () => {
		lookups = 0;
		restricted = new Set();
		Config.useRandomPlaylist = true;
		Config.useEntireRandomPlaylist = false;
		await RandomPlaylistDatabase.deleteAllVideos();
		VideoQueue.db.data.current_video = {};
		await VideoQueue.clear();
	});

	after(() => app.stop());

	for (const [name, route, body] of [
		['an empty random playlist', '/api/queue/random', () => ({ amount: 1 })],
		['an empty random playlist (several videos)', '/api/queue/random', () => ({ amount: 5 })],
		['an empty playlist', '/api/queue/playlist', () => ({ playlistId: empty })],
	]) {
		it(`explains that ${name} has no videos and leaves the queue alone`, async () => {
			for (const current of [{}, playing]) {
				VideoQueue.db.data.current_video = current;
				const res = await app.api('PUT', route, body());
				assert.equal(res.status, 'error');
				assert.match(res.message, /is empty|no videos/);
				assert.deepEqual(VideoQueue.getData(), { current_video: current, items: [] });
			}
		});
	}

	it('queues the chosen playlist also when a random one is the fallback', async () => {
		Config.useEntireRandomPlaylist = true;
		VideoQueue.db.data.current_video = playing;
		// A fallback playlist would answer with videos here
		const res = await app.api('PUT', '/api/queue/randomPlaylist', { playlist_id: empty });
		assert.match(res.message, /contains no videos/);
		assert.deepEqual(ids(), []);
	});

	it('picks a random playlist that has videos when asked to', async () => {
		VideoQueue.db.data.current_video = playing;
		for (let i = 0; i < 10; i++) {
			await VideoQueue.clear();
			assert.equal((await app.api('PUT', '/api/queue/randomPlaylist', { playlist_id: empty, use_entire_random_playlist: true })).status, 'success');
			assert.deepEqual(ids(), ['a', 'b']);
		}
	});

	it('plays the one playable video of the random playlist, and answers when there is none', async () => {
		await RandomPlaylistDatabase.addVideos(['a', 'b', 'c']);
		restricted = new Set(['a', 'b']);
		for (let i = 0; i < 10; i++) assert.equal((await app.api('POST', '/api/queue/next')).data?.id, 'c');

		restricted.add('c');
		lookups = 0;
		assert.match((await app.api('POST', '/api/queue/next')).message, /No more items/);
		assert.equal(lookups, 3);
	});

	it('plays a whole random playlist from its first video on', async () => {
		Config.useEntireRandomPlaylist = true;
		assert.equal((await app.api('GET', '/api/queue/current')).data?.id, 'a');
		assert.deepEqual(ids(), ['b']);
	});
});

describe('the server process', () => {
	let dataDir;
	let port;
	let children;

	beforeEach(async () => {
		children = [];
		dataDir = fs.mkdtempSync(path.join(path.dirname(tmpDir), 'aotv-main-'));
		const probe = net.createServer().listen(0);
		await once(probe, 'listening');
		({ port } = probe.address());
		probe.close();
		await once(probe, 'close');
		fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ server: { port }, update_check: { enabled: false } }));
	});

	const start = (preload = '') => {
		const preloadPath = path.join(dataDir, 'preload.mjs');
		fs.writeFileSync(preloadPath, preload);
		const env = { ...process.env, AOTV_DATA_DIR: dataDir, AOTV_CACHE_DIR: path.join(dataDir, 'cache'), AOTV_LOG_SILENT: '1' };
		delete env.NODE_TEST_CONTEXT;
		const child = fork(MAIN, [], { execArgv: ['--import', pathToFileURL(preloadPath).href], env, stdio: 'ignore' });
		children.push(child);
		return child;
	};
	const firstEvent = child => Promise.race([
		once(child, 'message').then(([message]) => message.type),
		once(child, 'exit').then(([code]) => code),
	]);
	const queue = async () => (await (await fetch(`http://127.0.0.1:${port}/api/queue`, { headers: { authorization: PASSWORD } })).json()).data;

	const cleanUp = async () => {
		for (const child of children) {
			if (child.exitCode !== null || child.signalCode) continue;
			child.kill('SIGKILL');
			await once(child, 'exit');
		}
		fs.rmSync(dataDir, { recursive: true, force: true });
	};

	it('logs a stray rejection and goes on, but still ends on an uncaught exception', async t => {
		t.after(cleanUp);
		const child = start(`process.on('message', message => {
			if (message === 'reject') Promise.reject(new Error('stray'));
			else throw new Error('fatal');
		});`);
		assert.equal(await firstEvent(child), 'ready');

		child.send('reject');
		for (let i = 0; i < 5; i++) assert.deepEqual((await queue()).items, []);
		assert.equal(child.exitCode, null);

		const exited = once(child, 'exit');
		child.send('throw');
		assert.equal((await exited)[0], 1);
	});

	it('ends with an error and never reports ready when the port is taken', async t => {
		t.after(cleanUp);
		const blocker = net.createServer().listen(port);
		await once(blocker, 'listening');
		t.after(() => blocker.close());
		assert.equal(await firstEvent(start()), 1);
	});

	it('ends with an error when the start fails', async t => {
		t.after(cleanUp);
		fs.mkdirSync(path.join(dataDir, 'data.db'));
		assert.equal(await firstEvent(start()), 1);
	});

	it('answers the first request with the saved queue', async t => {
		t.after(cleanUp);
		const saved = { current_video: { id: 'now', source_type: 'local' }, items: [{ id: 'next', source_type: 'local' }] };
		fs.writeFileSync(path.join(dataDir, 'queue.json'), JSON.stringify(saved));
		const child = start(`
			import fsPromises from 'node:fs/promises';
			import { syncBuiltinESMExports } from 'node:module';
			const { readFile } = fsPromises;
			fsPromises.readFile = async (file, ...args) => {
				if (String(file).endsWith('queue.json')) await new Promise(resolve => setTimeout(resolve, 1500));
				return readFile(file, ...args);
			};
			syncBuiltinESMExports();`);
		assert.equal(await firstEvent(child), 'ready');
		assert.deepEqual(await queue(), saved);
	});

	it('starts with damaged queue and history files and keeps a copy of them', async t => {
		t.after(cleanUp);
		for (const file of ['queue.json', 'history.json']) fs.writeFileSync(path.join(dataDir, file), '{"items":[{"id"');
		assert.equal(await firstEvent(start()), 'ready');
		assert.deepEqual(await queue(), { current_video: {}, items: [] });
		for (const file of ['queue.json', 'history.json']) assert.equal(fs.readFileSync(path.join(dataDir, `${file}.corrupt`), 'utf8'), '{"items":[{"id"');
	});
});
