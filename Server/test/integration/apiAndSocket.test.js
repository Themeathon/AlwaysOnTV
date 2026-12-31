import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, describe, it } from 'node:test';

import { io as createClient } from 'socket.io-client';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-integration-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { closeDatabase, initializeDatabase } = await import('../../src/db/index.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { createApp } = await import('../../src/Koa.js');
const { default: HistoryQueue } = await import('../../src/queue/HistoryQueue.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Socket } = await import('../../src/Socket.js');
const { default: Config, TwitchConfig, YouTubeConfig } = await import('../../src/utils/Config.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');
const { default: DownloadManager } = await import('../../src/utils/ytdl/DownloadManager.js');
const { default: ytdl } = await import('../../src/utils/ytdl/index.js');

const AUTH_HEADERS = {
	'authorization': 'AlwaysOnTV',
	'content-type': 'application/json',
};

function waitForEvent(socket, event, timeoutMs = 3000) {
	return new Promise((resolve, reject) => {
		const timer = globalThis.setTimeout(() => {
			socket.off(event, onEvent);
			reject(new Error(`Timed out waiting for socket event "${event}"`));
		}, timeoutMs);
		function onEvent(payload) {
			globalThis.clearTimeout(timer);
			resolve(payload);
		}
		socket.once(event, onEvent);
	});
}

function connectSocket(url, password) {
	return new Promise((resolve, reject) => {
		const client = createClient(url, {
			auth: { password },
			forceNew: true,
			reconnection: false,
			transports: ['websocket'],
		});
		const onConnect = () => {
			client.off('connect_error', onError);
			resolve(client);
		};
		const onError = err => {
			client.off('connect', onConnect);
			client.close();
			reject(err);
		};
		client.once('connect', onConnect);
		client.once('connect_error', onError);
	});
}

describe('API and Socket.io integration', () => {
	let server;
	let baseUrl;
	const sockets = [];
	const originals = {};

	before(async () => {
		await initializeDatabase({ filename: path.join(tmpDir, 'integration.db') });
		await HistoryQueue.ready;
		await VideoQueue.ready;

		originals.hasAppCredentials = Twitch.hasAppCredentials;
		originals.getGamesByTwitchID = Twitch.getGamesByTwitchID;
		originals.twitchUpdate = Twitch.updateChannelInformation;
		originals.youtubeUpdate = YouTube.updateTitle;
		originals.getVideoInfo = ytdl.getVideoInfo;
		originals.getDashMPD = ytdl.getDashMPD;
		originals.warmVideo = ytdl.warmVideo;
		originals.cleanStaleCache = DownloadManager.cleanStaleCache;
		originals.deleteDownloadedVideo = DownloadManager.deleteDownloadedVideo;

		Twitch.hasAppCredentials = () => true;
		Twitch.getGamesByTwitchID = async id => [{
			id: String(id),
			name: `Game ${id}`,
			box_art_url: 'https://example.com/{width}x{height}.jpg',
		}];
		Twitch.updateChannelInformation = async () => true;
		YouTube.updateTitle = async () => {};
		ytdl.getVideoInfo = async id => ({
			videoDetails: {
				videoId: id,
				title: `Video ${id}`,
				thumbnails: [{ url: `https://example.com/${id}.jpg` }],
				lengthSeconds: 180,
				age_restricted: false,
			},
		});
		ytdl.getDashMPD = async () => '<MPD/>';
		ytdl.warmVideo = async () => {};
		DownloadManager.cleanStaleCache = () => {};
		DownloadManager.deleteDownloadedVideo = () => {};

		TwitchConfig.accessToken = 'secret-twitch-access';
		TwitchConfig.refreshToken = 'secret-twitch-refresh';
		TwitchConfig.appAccessToken = 'secret-twitch-app';
		YouTubeConfig.accessToken = 'secret-yt-access';
		YouTubeConfig.refreshToken = 'secret-yt-refresh';

		const app = await createApp();
		server = app.listen(0, '127.0.0.1');
		await new Promise(resolve => { server.once('listening', resolve); });
		Socket.setup(server);

		const { port } = server.address();
		baseUrl = `http://127.0.0.1:${port}`;
	});

	after(async () => {
		for (const client of sockets) {
			client.disconnect();
			client.close();
		}

		Twitch.hasAppCredentials = originals.hasAppCredentials;
		Twitch.getGamesByTwitchID = originals.getGamesByTwitchID;
		Twitch.updateChannelInformation = originals.twitchUpdate;
		YouTube.updateTitle = originals.youtubeUpdate;
		ytdl.getVideoInfo = originals.getVideoInfo;
		ytdl.getDashMPD = originals.getDashMPD;
		ytdl.warmVideo = originals.warmVideo;
		DownloadManager.cleanStaleCache = originals.cleanStaleCache;
		DownloadManager.deleteDownloadedVideo = originals.deleteDownloadedVideo;

		server?.closeIdleConnections?.();
		await Socket.close();
		if (server?.listening) {
			server.closeAllConnections?.();
			await new Promise(resolve => { server.close(resolve); });
		}
		await closeDatabase();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('enforces authentication via Authorization header, Cookie, and password_enabled toggle', async () => {
		const unauth = await fetch(`${baseUrl}/api/games`);
		assert.equal(unauth.status, 401);

		const byHeader = await fetch(`${baseUrl}/api/games`, {
			headers: { authorization: 'AlwaysOnTV' },
		});
		assert.equal(byHeader.status, 200);

		const byCookie = await fetch(`${baseUrl}/api/games`, {
			headers: { cookie: 'password=AlwaysOnTV' },
		});
		assert.equal(byCookie.status, 200);

		Config.passwordEnabled = false;
		try {
			const open = await fetch(`${baseUrl}/api/games`);
			assert.equal(open.status, 200);
		} finally {
			Config.passwordEnabled = true;
		}
	});

	it('returns 400 with { status: "error", message } on Joi validation failures', async () => {
		const res = await fetch(`${baseUrl}/api/games`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ twitchGameId: 'not-a-number' }),
		});
		assert.equal(res.status, 400);
		const body = await res.json();
		assert.equal(body.status, 'error');
		assert.equal(typeof body.message, 'string');
		assert.ok(body.message.includes('Validation Error'));
	});

	it('supports core API CRUD round-trips across games, videos, playlists, random-playlist, queue, history, settings, and update', async () => {
		// Games CRUD
		let res = await fetch(`${baseUrl}/api/games`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ twitchGameId: '12345' }),
		});
		assert.equal(res.status, 200);
		assert.equal((await res.json()).data.id, '12345');

		res = await fetch(`${baseUrl}/api/games/id/12345`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ title: 'Renamed Game' }),
		});
		assert.equal(res.status, 200);
		assert.equal((await res.json()).data.title, 'Renamed Game');

		res = await fetch(`${baseUrl}/api/games/id/12345`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.title, 'Renamed Game');

		// Videos CRUD
		res = await fetch(`${baseUrl}/api/videos`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ videoId: 'vidApi00001', gameId: '12345', addToRandomPlaylist: false }),
		});
		assert.equal(res.status, 200);
		assert.equal((await res.json()).data.video.id, 'vidApi00001');

		res = await fetch(`${baseUrl}/api/videos/id/vidApi00001`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ title: 'Renamed Video' }),
		});
		assert.equal((await res.json()).data.title, 'Renamed Video');

		res = await fetch(`${baseUrl}/api/videos`, { headers: AUTH_HEADERS });
		assert.ok((await res.json()).data.some(v => v.id === 'vidApi00001'));

		// Playlists CRUD (including duplicate titles)
		res = await fetch(`${baseUrl}/api/playlists`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ title: 'Duplicate Name' }),
		});
		const pl1 = (await res.json()).data;

		res = await fetch(`${baseUrl}/api/playlists`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ title: 'Duplicate Name' }),
		});
		const pl2 = (await res.json()).data;
		assert.notEqual(pl1.id, pl2.id);
		assert.equal(pl1.title, pl2.title);

		res = await fetch(`${baseUrl}/api/playlists/id/${pl1.id}/video`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ videoId: 'vidApi00001' }),
		});
		assert.equal(res.status, 200);

		res = await fetch(`${baseUrl}/api/playlists/id/${pl1.id}`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.videos.length, 1);

		res = await fetch(`${baseUrl}/api/playlists/id/${pl1.id}`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ title: 'Renamed Playlist' }),
		});
		assert.equal((await res.json()).data.title, 'Renamed Playlist');

		// Random playlist CRUD
		res = await fetch(`${baseUrl}/api/random-playlist`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ videoIds: ['vidApi00001'] }),
		});
		assert.deepEqual((await res.json()).data.inserted, ['vidApi00001']);

		res = await fetch(`${baseUrl}/api/random-playlist`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.videoCount, 1);

		res = await fetch(`${baseUrl}/api/random-playlist/random`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.id, 'vidApi00001');

		// Queue & History
		res = await fetch(`${baseUrl}/api/queue/video`, {
			method: 'PUT',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ videoId: 'vidApi00001' }),
		});
		assert.equal(res.status, 200);

		res = await fetch(`${baseUrl}/api/queue/current`, { headers: AUTH_HEADERS });
		const current = (await res.json()).data;
		assert.equal(current.id, 'vidApi00001');

		// A player leaving an older play joins the current one instead of advancing
		res = await fetch(`${baseUrl}/api/queue/next`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ playId: 'older-play' }),
		});
		assert.equal((await res.json()).data.play_id, current.play_id);

		res = await fetch(`${baseUrl}/api/queue`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.current_video.id, 'vidApi00001');

		res = await fetch(`${baseUrl}/api/history`, { headers: AUTH_HEADERS });
		assert.equal((await res.json()).data.items[0].id, 'vidApi00001');

		res = await fetch(`${baseUrl}/api/queue`, { method: 'DELETE', headers: AUTH_HEADERS });
		assert.equal(res.status, 200);

		// Settings (strips secrets/tokens)
		res = await fetch(`${baseUrl}/api/settings`, { headers: AUTH_HEADERS });
		const settings = (await res.json()).data;
		assert.equal('password' in settings, false);
		assert.equal('access_token' in settings.twitch, false);
		assert.equal('refresh_token' in settings.twitch, false);
		assert.equal('app_access_token' in settings.twitch, false);
		assert.equal('access_token' in settings.youtube, false);
		assert.equal('refresh_token' in settings.youtube, false);
		assert.equal(settings.twitch.connected, true);
		assert.equal(settings.youtube.connected, true);

		res = await fetch(`${baseUrl}/api/settings`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ max_video_quality: 720 }),
		});
		assert.equal(res.status, 200);
		assert.equal(Config.maxVideoQuality, 720);

		// Update & dismiss
		res = await fetch(`${baseUrl}/api/update`, { headers: AUTH_HEADERS });
		const updateInfo = (await res.json()).data;
		assert.equal(typeof updateInfo.current_version, 'string');
		assert.equal(typeof updateInfo.update_available, 'boolean');

		res = await fetch(`${baseUrl}/api/update/dismiss`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ version: 'v9.9.9' }),
		});
		assert.equal((await res.json()).data.dismissed_version, 'v9.9.9');

		// Cleanup created records via delete routes
		await fetch(`${baseUrl}/api/random-playlist/delete`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ videoIds: ['vidApi00001'] }),
		});
		await fetch(`${baseUrl}/api/playlists/id/${pl1.id}/delete`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ force: true }),
		});
		await fetch(`${baseUrl}/api/playlists/id/${pl2.id}/delete`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ force: true }),
		});
		await fetch(`${baseUrl}/api/videos/id/vidApi00001/delete`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ force: true }),
		});
		await fetch(`${baseUrl}/api/games/id/12345/delete`, {
			method: 'POST',
			headers: AUTH_HEADERS,
			body: JSON.stringify({ force: true }),
		});
	});

	it('streams local media via GET /api/local-media/local/:id with 200, 206, 416, and 404 responses', async () => {
		const dummyPath = path.join(tmpDir, 'sample.mp4');
		const content = '0123456789abcdef';
		fs.writeFileSync(dummyPath, content);

		await VideoDatabase.createVideo({
			id: 'local-stream-1',
			title: 'Local MP4',
			gameId: '499973',
			thumbnail_url: 'https://example.com/local.jpg',
			length: 10,
			source_type: 'local',
			file_path: dummyPath,
		});

		const fullRes = await fetch(`${baseUrl}/api/local-media/local/local-stream-1`, { headers: AUTH_HEADERS });
		assert.equal(fullRes.status, 200);
		assert.equal(fullRes.headers.get('accept-ranges'), 'bytes');
		assert.equal(fullRes.headers.get('content-type'), 'video/mp4');
		assert.equal(await fullRes.text(), content);

		const partialRes = await fetch(`${baseUrl}/api/local-media/local/local-stream-1`, {
			headers: { ...AUTH_HEADERS, range: 'bytes=0-3' },
		});
		assert.equal(partialRes.status, 206);
		assert.equal(partialRes.headers.get('content-range'), `bytes 0-3/${content.length}`);
		assert.equal(await partialRes.text(), '0123');

		const outOfRangeRes = await fetch(`${baseUrl}/api/local-media/local/local-stream-1`, {
			headers: { ...AUTH_HEADERS, range: 'bytes=100-200' },
		});
		assert.equal(outOfRangeRes.status, 416);
		assert.equal(outOfRangeRes.headers.get('content-range'), `bytes */${content.length}`);

		const missingRes = await fetch(`${baseUrl}/api/local-media/local/does-not-exist`, { headers: AUTH_HEADERS });
		assert.equal(missingRes.status, 404);
	});

	it('handles Socket.io auth, player_status lifecycle, playback_update broadcast, and request_video_time', async () => {
		await assert.rejects(
			connectSocket(baseUrl, 'wrong-password'),
			/Unauthorized/,
		);

		const dashboard = await connectSocket(baseUrl, 'AlwaysOnTV');
		const player = await connectSocket(baseUrl, 'AlwaysOnTV');
		sockets.push(dashboard, player);

		// Register player -> player_status { active: true }
		const activePromise = waitForEvent(dashboard, 'player_status');
		player.emit('player_register');
		assert.deepEqual(await activePromise, { active: true });

		// playback_update -> broadcasts update_dashboard & updates server state
		const dashboardUpdatePromise = waitForEvent(dashboard, 'update_dashboard');
		player.emit('playback_update', { time: 42.5, length: 180 });
		assert.deepEqual(await dashboardUpdatePromise, { time: 42.5, length: 180 });

		// request_video_time returns { progress, length, playerActive } (regression test for 82fa3bd)
		const timePromise = waitForEvent(dashboard, 'request_video_time');
		dashboard.emit('request_video_time');
		assert.deepEqual(await timePromise, {
			progress: 42.5,
			length: 180,
			playerActive: true,
		});

		// Unregister player -> player_status { active: false }
		const inactivePromise = waitForEvent(dashboard, 'player_status');
		player.emit('player_unregister');
		assert.deepEqual(await inactivePromise, { active: false });

		const timeAfterUnregisterPromise = waitForEvent(dashboard, 'request_video_time');
		dashboard.emit('request_video_time');
		assert.deepEqual(await timeAfterUnregisterPromise, {
			progress: 42.5,
			length: 180,
			playerActive: false,
		});

		// Re-register then disconnect -> player_status { active: false }
		const reActivePromise = waitForEvent(dashboard, 'player_status');
		player.emit('player_register');
		assert.deepEqual(await reActivePromise, { active: true });

		const disconnectInactivePromise = waitForEvent(dashboard, 'player_status');
		player.disconnect();
		assert.deepEqual(await disconnectInactivePromise, { active: false });
	});

	it('lets one player lead playback, prefers OBS, and hands over when the leader leaves', async () => {
		const [dashboard, first, second, obs] = await Promise.all(
			Array.from({ length: 4 }, () => connectSocket(baseUrl, 'AlwaysOnTV')),
		);
		sockets.push(dashboard, first, second, obs);
		const { play_id: playId } = VideoQueue.getCurrentVideo();
		assert.ok(playId);

		const times = [];
		dashboard.on('update_dashboard', msg => times.push(msg.time));
		// The server answers in order, so a reply means the update before it was handled
		const update = async (player, msg) => {
			player.emit('playback_update', { length: 180, playId, ...msg });
			const handled = waitForEvent(player, 'request_video_time');
			player.emit('request_video_time');
			await handled;
		};

		await update(first, { time: 10 });
		await update(second, { time: 5 });
		await update(first, { time: 11, playId: 'older-play' });
		await update(obs, { time: 20, isObs: true });
		await update(first, { time: 12 });

		const registered = waitForEvent(dashboard, 'player_status');
		obs.emit('player_register');
		await registered;
		const gone = waitForEvent(dashboard, 'player_status');
		obs.disconnect();
		await gone;

		const last = waitForEvent(dashboard, 'update_dashboard');
		await update(second, { time: 21 });
		await last;

		assert.deepEqual(times, [10, 20, 21]);
	});
});
