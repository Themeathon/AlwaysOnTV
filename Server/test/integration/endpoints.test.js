import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { io } from 'socket.io-client';

import { fakeCommand, NEEDS_SHELL, PASSWORD, startApp, tmpDir } from '../helpers/app.js';

const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Config, LocalMediaConfig, TwitchConfig, YouTubeConfig } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');
const { default: UpdateChecker } = await import('../../src/utils/UpdateChecker.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');

const DEFAULT_GAME = '499973';

describe('API endpoints', () => {
	let app;
	let api;
	let socket;

	const ok = async (...args) => {
		const res = await api(...args);
		assert.equal(res.status, 'success', `${args[0]} ${args[1]}: ${res.message}`);
		return res.data;
	};
	const fails = async (pattern, ...args) => {
		const res = await api(...args);
		assert.equal(res.status, 'error', `${args[0]} ${args[1]} should fail`);
		assert.match(res.message, pattern);
	};
	const nextEvent = event => new Promise(resolve => { socket.once(event, resolve); });
	const queueIds = async () => (await ok('GET', '/api/queue')).items.map(video => video.id);

	before(async () => {
		app = await startApp();
		// The envelope's own status is what these tests check; http.test.js covers the status codes
		api = async (method, route, body) => {
			const res = await fetch(`${app.baseUrl}${route}`, {
				method,
				headers: { 'authorization': PASSWORD, 'content-type': 'application/json' },
				body: body && JSON.stringify(body),
			});
			return res.json();
		};

		// Nothing here may reach YouTube
		YTDL.getVideoInfo = async () => ({ videoDetails: { age_restricted: false } });
		YTDL.getDashMPD = async () => '<MPD/>';
		YTDL.warmVideo = async () => {};

		for (let i = 1; i <= 4; i++) {
			await VideoDatabase.createVideo({
				id: `video-${i}`,
				title: `Video ${i}`,
				gameId: DEFAULT_GAME,
				thumbnail_url: '',
				length: i === 4 ? 0 : i * 10,
				source_type: i === 3 ? 'local' : 'youtube',
				file_path: i === 3 ? path.join(tmpDir, 'three.mp4') : '',
			});
			// Created within the same second otherwise, which leaves their order open
			await VideoDatabase.getKnex().where({ id: `video-${i}` }).update({ created_at: `2020-01-0${i} 00:00:00` });
		}

		socket = io(app.baseUrl, { auth: { password: PASSWORD }, transports: ['websocket'] });
		await nextEvent('connect');
	});

	after(async () => {
		socket.close();
		await app.stop();
	});

	it('requires the password on every route except the sign-in and static files', async () => {
		const routes = [
			['GET', '/api/games'], ['GET', '/api/videos'], ['GET', '/api/playlists'], ['GET', '/api/random-playlist'],
			['GET', '/api/queue'], ['POST', '/api/queue/next'], ['GET', '/api/history'], ['GET', '/api/settings'],
			['POST', '/api/settings'], ['POST', '/api/twitch/update'], ['GET', '/api/update'], ['POST', '/api/update/self'],
			['POST', '/api/update/release'], ['POST', '/api/videos/scan-local'], ['POST', '/api/youtube/get-video'],
			['GET', '/api/youtube/cookies'], ['PUT', '/api/youtube/cookies'], ['DELETE', '/api/youtube/cookies'],
			['POST', '/api/youtube/yt-dlp/update'], ['GET', '/api/local-media/local/video-3'], ['GET', '/auth/connect/twitch'], ['GET', '/auth/connect/youtube'],
		];
		for (const [method, route] of routes) {
			const { status } = await fetch(`${app.baseUrl}${route}`, { method });
			assert.equal(status, 401, `${method} ${route}`);
		}
	});

	describe('games', () => {
		before(() => {
			TwitchConfig.clientID = 'id';
			TwitchConfig.clientSecret = 'secret';
			Twitch.getGamesByTwitchID = async id => id === '404' ? [] : [{ id, name: `Game ${id}`, box_art_url: 'https://x/{width}x{height}.jpg' }];
			Twitch.searchCategories = async () => [
				{ id: '1', name: 'Music Construction Set', box_art_url: 'https://x/a-52x72.jpg' },
				{ id: '2', name: 'Music', box_art_url: 'https://x/b-52x72.jpg' },
			];
		});

		it('searches Twitch by name and ID, exact matches first', async () => {
			const byName = await ok('POST', '/api/twitch/search-games', { name: 'music' });
			assert.deepEqual(byName.map(game => game.name), ['Music', 'Music Construction Set']);
			assert.equal(byName[0].box_art_url, 'https://x/b-500x700.jpg');
			assert.equal((await ok('POST', '/api/twitch/search-games', { name: 'ID=77' }))[0].name, 'Game 77');
		});

		it('adds, finds, sorts, reorders and deletes games', async () => {
			assert.equal((await ok('PUT', '/api/games', { twitchGameId: '10' })).thumbnail_url, 'https://x/500x700.jpg');
			await ok('PUT', '/api/games', { twitchGameId: '11' });
			await fails(/already exists/, 'PUT', '/api/games', { twitchGameId: '10' });
			await fails(/Couldn't find a Twitch category/, 'PUT', '/api/games', { twitchGameId: '404' });

			assert.equal((await ok('POST', '/api/games/name', { title: 'Game 1' })).length, 2);
			const ascending = (await ok('GET', '/api/games/asc')).map(game => game.id);
			assert.deepEqual((await ok('GET', '/api/games/desc')).map(game => game.id), ascending.toReversed());

			await ok('POST', '/api/games/order', { id: '11', newIndex: 1 });
			assert.equal((await ok('GET', '/api/games'))[0].id, '11');
			await fails(/newIndex/, 'POST', '/api/games/order', { id: '11', newIndex: 0 });

			await ok('POST', '/api/games/id/10/delete', {});
			await fails(/Couldn't find game/, 'GET', '/api/games/id/10');
			await fails(/Couldn't find game/, 'POST', '/api/games/id/10', { title: 'x' });
			await fails(/Couldn't find game/, 'POST', '/api/games/id/10/delete', {});
			await fails(/invalid value/, 'POST', `/api/games/id/${DEFAULT_GAME}/delete`, { force: true });
		});

		it('explains missing Twitch credentials', async () => {
			TwitchConfig.clientSecret = '';
			await fails(/requires the Twitch integration/, 'PUT', '/api/games', { twitchGameId: '12' });
			await fails(/requires the Twitch integration/, 'POST', '/api/twitch/search-games', { name: 'x' });
			TwitchConfig.clientSecret = 'secret';
		});
	});

	describe('videos', () => {
		it('lists in both orders and links local files', async () => {
			const ascending = await ok('GET', '/api/videos/asc');
			assert.deepEqual((await ok('GET', '/api/videos/desc')).map(video => video.id), ascending.map(video => video.id).toReversed());
			assert.equal(ascending.find(video => video.id === 'video-3').stream_url, '/api/local-media/local/video-3');
			assert.equal((await ok('GET', '/api/videos/id/video-1')).title, 'Video 1');
		});

		it('rejects unknown videos and games', async () => {
			await fails(/Couldn't find video/, 'GET', '/api/videos/id/none');
			await fails(/No video with ID/, 'POST', '/api/videos/id/none', { title: 'x' });
			await fails(/No game with ID/, 'POST', '/api/videos/id/video-1', { gameId: 'none' });
			await fails(/Couldn't find game/, 'PUT', '/api/videos', { videoId: 'x', gameId: 'none' });
			await fails(/Couldn't find video/, 'POST', '/api/videos/id/none/delete', {});
			await fails(/must contain at least one of/, 'POST', '/api/videos/id/video-1', {});
		});
	});

	describe('playlists', () => {
		it('manages the videos of a playlist and queues it in order', async () => {
			const { id } = await ok('PUT', '/api/playlists', { title: '  Evening  ' });
			const order = async () => (await ok('GET', `/api/playlists/id/${id}`)).videos.map(video => video.id);

			await ok('PUT', `/api/playlists/id/${id}/video`, { videoId: ['video-2', 'video-1', 'video-3'] });
			assert.deepEqual(await order(), ['video-2', 'video-1', 'video-3']);
			await ok('POST', `/api/playlists/id/${id}/video`, { index: 3, newIndex: 1 });
			assert.deepEqual(await order(), ['video-3', 'video-2', 'video-1']);
			await ok('POST', `/api/playlists/id/${id}/video/delete`, { index: 2 });
			assert.deepEqual(await order(), ['video-3', 'video-1']);

			await fails(/No video at index 9/, 'POST', `/api/playlists/id/${id}/video/delete`, { index: 9 });
			await fails(/No video at index 9/, 'POST', `/api/playlists/id/${id}/video`, { index: 9, newIndex: 1 });
			await fails(/Couldn't find video\(s\).*none/, 'PUT', `/api/playlists/id/${id}/video`, { videoId: ['video-1', 'none'] });

			assert.equal((await ok('GET', '/api/playlists')).find(playlist => playlist.id === id).title, 'Evening');

			await ok('PUT', '/api/queue/playlist', { playlistId: id });
			const { current_video } = await ok('GET', '/api/queue');
			assert.equal(current_video.id, 'video-3');
			assert.deepEqual(await queueIds(), ['video-1']);
			await ok('PUT', '/api/queue/randomPlaylist', { playlist_id: id });
			assert.deepEqual(await queueIds(), ['video-1', 'video-3', 'video-1']);
			await ok('DELETE', '/api/queue');

			const blocked = await api('POST', `/api/playlists/id/${id}/delete`, {});
			assert.equal(blocked.status, 'error');
			await ok('POST', `/api/playlists/id/${id}/delete`, { force: true });
			await fails(/Couldn't find playlist/, 'GET', `/api/playlists/id/${id}`);
		});

		it('imports a YouTube playlist with its videos', async () => {
			const original = YTDL.getPlaylist;
			YTDL.getPlaylist = async id => ({
				id, title: 'Imported', videoCount: 1, thumbnail_url: '',
				videos: [{ id: 'import-1', title: 'One', thumbnail_url: '', length: 5, source_type: 'youtube' }],
			});
			try {
				const { id } = await ok('PUT', '/api/playlists', { youTubePlaylistID: 'PL123456789012345678', addNewToRandomPlaylist: true });
				const playlist = await ok('GET', `/api/playlists/id/${id}`);
				assert.equal(playlist.title, 'Imported');
				assert.deepEqual(playlist.videos.map(video => video.id), ['import-1']);
				assert.ok((await ok('GET', '/api/random-playlist')).videoCount >= 1);
				await ok('POST', '/api/videos/id/import-1/delete', { force: true });
			} finally {
				YTDL.getPlaylist = original;
			}
		});

		it('rejects blank titles, unknown games and unknown playlists', async () => {
			await fails(/title is required/, 'PUT', '/api/playlists', { title: '   ' });
			await fails(/Couldn't find game/, 'PUT', '/api/playlists', { title: 'x', gameId: 'none' });
			for (const [method, route, body] of [
				['POST', '/api/playlists/id/999/delete', {}],
				['PUT', '/api/playlists/id/999/video', { videoId: 'video-1' }],
				['POST', '/api/playlists/id/999/video', { index: 1, newIndex: 2 }],
				['POST', '/api/playlists/id/999/video/delete', { index: 1 }],
				['PUT', '/api/queue/playlist', { playlistId: 999 }],
				['PUT', '/api/queue/randomPlaylist', { playlist_id: 999 }],
			]) await fails(/playlist/i, method, route, body);
			await fails(/No playlist/, 'POST', '/api/playlists/id/999', { title: 'x' });

			const { id } = await ok('PUT', '/api/playlists', { title: 'Kept' });
			await fails(/title is required/, 'POST', `/api/playlists/id/${id}`, { title: '   ' });
			await ok('POST', `/api/playlists/id/${id}`, { title: ' Renamed ' });
			assert.equal((await ok('GET', `/api/playlists/id/${id}`)).title, 'Renamed');
			await ok('POST', `/api/playlists/id/${id}/delete`, {});
		});
	});

	describe('queue', () => {
		it('adds, moves, removes, plays through and tells every client', async () => {
			VideoQueue.db.data.current_video = {};
			await ok('DELETE', '/api/queue');
			for (const n of [1, 2, 3, 4]) await ok('PUT', '/api/queue/video', { videoId: `video-${n}` });
			assert.deepEqual(await queueIds(), ['video-2', 'video-3', 'video-4']);

			await ok('POST', '/api/queue', { index: 2, newIndex: 'start' });
			assert.deepEqual(await queueIds(), ['video-4', 'video-2', 'video-3']);
			await ok('POST', '/api/queue', { index: 0, newIndex: 'end' });
			assert.deepEqual(await queueIds(), ['video-2', 'video-3', 'video-4']);

			const update = nextEvent('queue_history_update');
			await ok('DELETE', '/api/queue/2');
			assert.deepEqual((await update).queue.items.map(video => video.id), ['video-2', 'video-3']);
			await fails(/Invalid value for index/, 'DELETE', '/api/queue/abc');

			const announced = nextEvent('next_video');
			const second = await ok('POST', '/api/queue/next');
			await announced;
			assert.equal(second.id, 'video-2');
			assert.equal(second.source_type, 'youtube');
			assert.equal(second.video_quality, Config.maxVideoQuality);

			const third = await ok('POST', '/api/queue/next');
			assert.equal(third.stream_url, '/api/local-media/local/video-3');
			assert.equal('file_path' in third, false);
			assert.equal((await ok('GET', '/api/queue/current')).stream_url, third.stream_url);
			assert.deepEqual((await ok('GET', '/api/history')).items.slice(0, 2).map(video => video.id), ['video-3', 'video-2']);
		});

		it('writes the queue to disk', () => {
			const saved = JSON.parse(fs.readFileSync(PATHS.queue, 'utf8'));
			assert.equal(saved.current_video.id, 'video-3');
		});

		it('adds random videos and falls back to them when the queue is empty', async () => {
			await ok('PUT', '/api/random-playlist', { videoIds: ['video-1', 'video-2'] });
			await ok('PUT', '/api/queue/random', { amount: 2 });
			assert.deepEqual((await queueIds()).sort(), ['video-1', 'video-2']);
			await fails(/amount/, 'PUT', '/api/queue/random', { amount: 11 });
			await ok('DELETE', '/api/queue');

			Config.useRandomPlaylist = true;
			assert.match((await ok('POST', '/api/queue/next')).id, /^video-[12]$/);
			Config.useRandomPlaylist = false;
			await fails(/No more items/, 'POST', '/api/queue/next');
			Config.useRandomPlaylist = true;

			await ok('POST', '/api/random-playlist/delete', { videoIds: ['video-1', 'video-2'] });
			for (const { id } of (await ok('GET', '/api/random-playlist')).videos ?? []) await ok('POST', '/api/random-playlist/delete', { videoIds: id });
			await fails(/random playlist is empty/, 'GET', '/api/random-playlist/random');
		});

		it('offers a local video as fallback', async () => {
			assert.equal((await ok('GET', '/api/queue/fallback')).id, 'video-3');
		});
	});

	describe('settings', () => {
		it('saves every setting to disk and applies it', async () => {
			const values = {
				twitch_enabled: true, client_id: 'cid', client_secret: 'csecret', title_replacement: 'T {{videoTitle}}',
				youtube_enabled: true, youtube_client_id: 'yid', youtube_client_secret: 'ysecret', youtube_title_replacement: 'Y {{videoTitle}}',
				use_random_playlist: false, use_entire_random_playlist: true, max_video_quality: 480, prefetch_queue_amount: 4,
				youtube_playback_mode: 'download', local_media_fallback: true, star_prompt_seen: true, local_base_paths: ['/a', '/b'],
			};
			const response = await ok('POST', '/api/settings', values);
			assert.equal(JSON.stringify(response).includes('ysecret'), false);

			const saved = JSON.parse(fs.readFileSync(PATHS.config, 'utf8'));
			assert.deepEqual([saved.twitch.enabled, saved.twitch.client_id, saved.twitch.client_secret, saved.twitch.title_replacement], [true, 'cid', 'csecret', 'T {{videoTitle}}']);
			assert.deepEqual([saved.youtube.enabled, saved.youtube.client_id, saved.youtube.client_secret, saved.youtube.title_replacement], [true, 'yid', 'ysecret', 'Y {{videoTitle}}']);
			assert.deepEqual([saved.use_random_playlist, saved.use_entire_random_playlist, saved.max_video_quality, saved.prefetch_queue_amount], [false, true, 480, 4]);
			assert.deepEqual([saved.youtube_playback_mode, saved.local_media_fallback, saved.star_prompt_seen, saved.local_media.base_paths], ['download', true, true, ['/a', '/b']]);

			const shown = await ok('GET', '/api/settings');
			assert.equal(shown.max_video_quality, 480);
			assert.equal(shown.local_video_count, 1);

			await ok('POST', '/api/settings', { use_random_playlist: true, use_entire_random_playlist: false, max_video_quality: 1080, youtube_playback_mode: 'stream', twitch_enabled: false, youtube_enabled: false });
		});

		it('changes the password at once and can turn it off', async () => {
			const status = async password => (await fetch(`${app.baseUrl}/auth`, { method: 'POST', headers: password ? { authorization: password } : {} })).status;
			const disconnected = nextEvent('disconnect');
			await ok('POST', '/api/settings', { password: 'new' });
			assert.deepEqual([await status('new'), await status(PASSWORD), await status()], [200, 401, 401]);
			Config.password = PASSWORD;
			await ok('POST', '/api/settings', { password_enabled: false });
			assert.equal(await status(), 200);
			await ok('POST', '/api/settings', { password_enabled: true });
			assert.equal(await status(), 401);

			// Reconnects on its own; the tests below need the socket
			await disconnected;
			if (!socket.connected) await nextEvent('connect');
		});

		it('rejects invalid and empty changes', async () => {
			await fails(/prefetch_queue_amount/, 'POST', '/api/settings', { prefetch_queue_amount: 11 });
			await fails(/youtube_playback_mode/, 'POST', '/api/settings', { youtube_playback_mode: 'x' });
			await fails(/must contain at least one of/, 'POST', '/api/settings', {});
		});
	});

	describe('Twitch and YouTube sign-in', () => {
		it('redirects to the provider, accepts the callback once, and stores nothing on failure', async () => {
			const connected = [];
			Twitch.connectWithCode = async (...args) => { connected.push(['twitch', ...args]); };
			YouTube.connectWithCode = async (...args) => { connected.push(['youtube', ...args]); };

			for (const [service, host] of [['twitch', 'id.twitch.tv'], ['youtube', 'accounts.google.com']]) {
				const get = route => fetch(`${app.baseUrl}/auth/connect/${service}${route}`, { headers: { cookie: `password=${PASSWORD}` }, redirect: 'manual' });
				const redirect = await get('');
				assert.equal(redirect.status, 302);
				const url = new URL(redirect.headers.get('location'));
				assert.equal(url.host, host);
				assert.equal(url.searchParams.get('redirect_uri'), `${app.baseUrl}/auth/connect/${service}/callback`);

				const callback = `/callback?code=abc&state=${url.searchParams.get('state')}`;
				assert.match(await (await get(callback)).text(), /"status":200/);
				assert.deepEqual(connected.pop(), [service, 'abc', url.searchParams.get('redirect_uri')]);
				assert.match(await (await get(callback)).text(), /expired or is invalid/);
				assert.match(await (await get('/callback?error=denied&error_description=%3C%2Fscript%3E')).text(), /\\u003c\/script>/);
			}
			assert.equal(connected.length, 0);
		});

		it('explains missing YouTube credentials', async () => {
			YouTubeConfig.clientSecret = '';
			await fails(/Set your YouTube Client ID/, 'GET', '/auth/connect/youtube');
		});
	});

	describe('updates', () => {
		it('reports status and refuses to update when that is not possible', async () => {
			assert.equal((await ok('GET', '/api/update/self')).running, false);
			assert.equal((await ok('GET', '/api/update/release')).running, false);
			UpdateChecker.latestRelease = null;
			assert.equal((await api('POST', '/api/update/release')).status, 'error');
		});
	});

	describe('local media', () => {
		it('scans folders, creates thumbnails, and skips known files', NEEDS_SHELL, async () => {
			fakeCommand('ffprobe', 'for last; do :; done; [ "$last" = -version ] || { [ -f "$last" ] && echo 100.4; }');
			fakeCommand('ffmpeg', 'for last; do :; done; [ "$last" = -version ] || printf png > "$last"');
			const library = path.join(tmpDir, 'library');
			fs.mkdirSync(path.join(library, 'nested'), { recursive: true });
			for (const file of ['Holiday "1".mp4', 'nested/clip.WEBM', 'notes.txt']) fs.writeFileSync(path.join(library, file), 'x');
			LocalMediaConfig.localBasePaths = [library];

			const scan = async () => {
				const done = nextEvent('scan_complete');
				const { totalFilesFound } = await ok('POST', '/api/videos/scan-local');
				return { totalFilesFound, ...await done };
			};
			assert.deepEqual(await scan(), { totalFilesFound: 2, added: 2, skipped: 0, failed: 0 });
			assert.deepEqual(await scan(), { totalFilesFound: 2, added: 0, skipped: 2, failed: 0 });

			const clip = (await ok('GET', '/api/videos')).find(video => video.title === 'clip');
			assert.equal(clip.length, 100);
			assert.equal((await ok('GET', '/api/videos')).find(video => video.title === 'Holiday "1"').length, 100);
			assert.equal((await fetch(`${app.baseUrl}${clip.thumbnail_url}`)).status, 200);
			assert.equal(await (await fetch(`${app.baseUrl}${clip.stream_url}`, { headers: { cookie: `password=${PASSWORD}` } })).text(), 'x');
		});
	});

	describe('player events', () => {
		it('relays the dashboard controls to the other clients', async () => {
			const dashboard = io(app.baseUrl, { auth: { password: PASSWORD }, transports: ['websocket'], forceNew: true });
			await new Promise(resolve => { dashboard.once('connect', resolve); });
			try {
				for (const [event, payload] of [['set_video_time', 30], ['skip_video'], ['refresh_video'], ['update_playing_state', false]]) {
					const received = nextEvent(event);
					dashboard.emit(event, payload);
					assert.equal(await received, payload);
				}
			} finally {
				dashboard.close();
			}
		});

		it('fills in an unknown video length from the player', async () => {
			socket.emit('update_video_length', { id: 'video-4', length: 0 });
			socket.emit('update_video_length', { id: 'video-4', length: 77 });
			for (let i = 0; i < 100; i++) {
				if ((await ok('GET', '/api/videos/id/video-4')).length === 77) return;
			}
			assert.fail('length was not saved');
		});
	});
});
