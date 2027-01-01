import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import { io } from 'socket.io-client';

import { fakeCommand, NEEDS_SHELL, PASSWORD, startApp, tmpDir } from '../helpers/app.js';

const { default: GameDatabase } = await import('../../src/db/GameDatabase.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: Config, LocalMediaConfig } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');

const DEFAULT_GAME = '499973';
const thumbnail = name => path.join(PATHS.thumbnailsDir, name);

describe('videos API', () => {
	let app;
	let api;

	const createVideo = (id, data = {}) => VideoDatabase.createVideo({
		id, title: id, gameId: DEFAULT_GAME, thumbnail_url: '', length: 10, source_type: 'local', file_path: `/${id}.mp4`, ...data,
	});
	const createPlaylist = async videoId => {
		const { data: { id } } = await api('PUT', '/api/playlists', { title: 'Playlist' });
		await api('PUT', `/api/playlists/id/${id}/video`, { videoId });
		return id;
	};

	before(async () => {
		app = await startApp();
		api = app.api;
	});

	after(() => app.stop());

	describe('deleting', () => {
		it('keeps the thumbnail of a video that is still in a playlist, and says why it stays', async () => {
			await createVideo('used', { thumbnail_url: '/thumbnails/used.png' });
			fs.writeFileSync(thumbnail('used.png'), 'png');
			await createPlaylist('used');

			const refused = await api('POST', '/api/videos/id/used/delete', {});
			assert.equal(refused.status, 'error');
			assert.match(refused.message, /still in a playlist/);
			// The old code deleted the file without waiting for it
			await new Promise(resolve => { setTimeout(resolve, 50); });
			assert.ok(fs.existsSync(thumbnail('used.png')));

			assert.equal((await api('POST', '/api/videos/id/used/delete', { force: true })).status, 'success');
			assert.equal(fs.existsSync(thumbnail('used.png')), false);
		});

		it('takes the video out of the queue, but lets it play to the end', async () => {
			for (const id of ['gone', 'stays']) await createVideo(id);
			for (const videoId of ['gone', 'stays', 'gone', 'stays', 'gone']) await api('PUT', '/api/queue/video', { videoId });

			assert.equal((await api('POST', '/api/videos/id/gone/delete', {})).status, 'success');
			const { data } = await api('GET', '/api/queue');
			assert.equal(data.current_video.id, 'gone');
			assert.deepEqual(data.items.map(({ id }) => id), ['stays', 'stays']);
			await api('DELETE', '/api/queue');
		});

		it('succeeds when the thumbnail cannot be deleted', async () => {
			await createVideo('odd', { thumbnail_url: '/thumbnails/odd.png' });
			fs.mkdirSync(thumbnail('odd.png'));
			assert.equal((await api('POST', '/api/videos/id/odd/delete', {})).status, 'success');
			assert.equal(await VideoDatabase.getByID('odd'), undefined);
		});

		it('explains why a game or playlist in use stays', async () => {
			await GameDatabase.createGame('busy', 'Busy', 'https://x/y.jpg');
			await createVideo('busy-video', { gameId: 'busy' });
			assert.match((await api('POST', '/api/games/id/busy/delete', {})).message, /still has videos/);

			const playlistId = await createPlaylist('busy-video');
			assert.match((await api('POST', `/api/playlists/id/${playlistId}/delete`, {})).message, /still contains videos/);
		});
	});

	it('adds a YouTube video that has no thumbnail', async () => {
		YTDL.getVideoInfo = async () => ({ videoDetails: { videoId: 'bare', title: 'Bare', lengthSeconds: 5 } });
		const { status, message, data } = await api('PUT', '/api/videos', { videoId: 'bare', gameId: DEFAULT_GAME });
		assert.equal(status, 'success', message);
		assert.equal(data.video.thumbnail_url, '');
	});

	it('replaces an uploaded thumbnail, also one with another file extension', async () => {
		await createVideo('pictured');
		for (const name of ['a.png', 'b.JPG', 'c.jpg']) {
			const body = new FormData();
			body.append('thumbnail', new Blob([name]), name);
			const res = await fetch(`${app.baseUrl}/api/videos/id/pictured/thumbnail`, { method: 'POST', headers: { authorization: PASSWORD }, body });
			assert.equal(res.status, 200);
		}
		assert.deepEqual(fs.readdirSync(PATHS.thumbnailsDir).filter(name => name.startsWith('pictured')), ['pictured.jpg']);
		assert.equal(fs.readFileSync(thumbnail('pictured.jpg'), 'utf8'), 'c.jpg');
	});

	describe('scanning local videos', NEEDS_SHELL, () => {
		const library = path.join(tmpDir, 'library');
		const release = path.join(tmpDir, 'release');
		let socket;

		const nextScan = () => new Promise((resolve, reject) => {
			const timeout = setTimeout(() => reject(new Error('scan_complete never came')), 10_000);
			socket.once('scan_complete', result => { clearTimeout(timeout); resolve(result); });
		});
		const scan = () => api('POST', '/api/videos/scan-local');

		before(async () => {
			fs.mkdirSync(library);
			socket = io(app.baseUrl, { auth: { password: PASSWORD }, transports: ['websocket'] });
			await new Promise(resolve => { socket.once('connect', resolve); });
		});

		after(() => socket.close());

		beforeEach(() => {
			fakeCommand('ffprobe', '[ "$1" = -version ] || echo 100');
			fakeCommand('ffmpeg', 'for last; do :; done; [ "$last" = -version ] || printf png > "$last"');
			LocalMediaConfig.localBasePaths = [library];
			fs.rmSync(library, { recursive: true });
			fs.mkdirSync(library);
			fs.rmSync(release, { force: true });
		});

		it('answers other requests during a scan and refuses a second one', { timeout: 20_000 }, async () => {
			// Gives up after 3 seconds, so a server blocked by it fails the test instead of hanging
			fakeCommand('ffprobe', `[ "$1" = -version ] && exit; for i in $(seq 60); do [ -f "${release}" ] && echo 100 && exit; sleep 0.05; done; exit 1`);
			fs.writeFileSync(path.join(library, 'slow.mp4'), 'x');

			const done = nextScan();
			const [first, second] = await Promise.all([scan(), scan()]);
			assert.deepEqual([first.code, second.code].sort(), [200, 409]);
			assert.match([first, second].find(({ code }) => code === 409).message, /already running/);
			assert.equal((await scan()).code, 409);

			fs.writeFileSync(release, '');
			assert.deepEqual(await done, { added: 1, skipped: 0, failed: 0 });
			assert.equal((await VideoDatabase.tryGet({ title: 'slow' })).length, 100);

			const again = nextScan();
			assert.equal((await scan()).code, 200);
			assert.deepEqual(await again, { added: 0, skipped: 1, failed: 0 });
		});

		for (const command of ['ffprobe', 'ffmpeg']) {
			it(`gives up on a file ${command} hangs on`, { timeout: 20_000 }, async t => {
				const { commandOptions } = await import('../../src/api/videos/ScanLocalVideos.js');
				const { timeout } = commandOptions;
				commandOptions.timeout = 500;
				t.after(() => { commandOptions.timeout = timeout; });

				fakeCommand(command, '[ "$1" = -version ] || exec sleep 5');
				fs.writeFileSync(path.join(library, `hang-${command}.mp4`), 'x');

				const start = Date.now();
				const done = nextScan();
				await scan();
				assert.deepEqual(await done, { added: 1, skipped: 0, failed: 0 });
				assert.ok(Date.now() - start < 4000);
				assert.equal((await VideoDatabase.tryGet({ title: `hang-${command}` })).thumbnail_url, '');
			});
		}

		it('skips blank folders and says so when none is set', async () => {
			for (const paths of [[], [''], [' ', '']]) {
				Config.data.local_media.base_paths = paths;
				assert.match((await scan()).message, /No local media folder is set/);
			}

			fs.writeFileSync(path.join(library, 'one.mp4'), 'x');
			Config.data.local_media.base_paths = ['', library];
			const done = nextScan();
			assert.equal((await scan()).data.totalFilesFound, 1);
			assert.deepEqual(await done, { added: 1, skipped: 0, failed: 0 });
		});

		it('can scan again after missing tools and after a scan that broke off', async t => {
			fakeCommand('ffprobe', 'exit 1');
			assert.match((await scan()).message, /Missing system dependencies/);
			fakeCommand('ffprobe', '[ "$1" = -version ] || echo 100');

			const failing = t.mock.method(VideoDatabase, 'getMaxLocalVideoId', async () => { throw new Error('disk error'); });
			const broken = nextScan();
			assert.equal((await scan()).code, 200);
			assert.deepEqual(await broken, { added: 0, skipped: 0, failed: 0 });
			failing.mock.restore();

			const done = nextScan();
			assert.equal((await scan()).code, 200);
			await done;
		});
	});
});
