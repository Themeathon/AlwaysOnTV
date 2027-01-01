import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { after, afterEach, before, describe, it, mock } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { io as createClient } from 'socket.io-client';

import { PASSWORD, startApp, tmpDir } from '../helpers/app.js';

const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Socket } = await import('../../src/Socket.js');
const { default: Config } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: UpdateChecker } = await import('../../src/utils/UpdateChecker.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');

const ID = 'dQw4w9WgXcQ';

describe('security', () => {
	let app;
	const clients = [];

	before(async () => {
		app = await startApp();
	});

	afterEach(() => {
		for (const client of clients.splice(0)) client.close();
		Config.password = PASSWORD;
		Config.passwordEnabled = true;
		Config.update('player', { key: '' });
	});

	after(() => app.stop());

	const get = (route, headers = { authorization: PASSWORD }, method = 'GET') => fetch(`${app.baseUrl}${route}`, { method, headers });

	const connect = (options = {}) => new Promise((resolve, reject) => {
		const client = createClient(app.baseUrl, { auth: { password: PASSWORD }, forceNew: true, reconnection: false, transports: ['websocket'], ...options });
		clients.push(client);
		client.once('connect', () => resolve(client));
		client.once('connect_error', reject);
	});

	describe('media routes', () => {
		it('needs the password for every route, by header or cookie', async () => {
			fs.writeFileSync(path.join(PATHS.cacheDownloadsDir, `${ID}.mp4`), 'video');
			const routes = [
				`/api/local-media/local/${ID}`,
				`/api/youtube/get-source?videoId=${ID}`,
				`/api/youtube/get-mpd?videoId=${ID}`,
				`/api/youtube/${ID}/137`,
			];
			const original = YTDL.getCachedVideoAndAudioStreams;
			let lookups = 0;
			YTDL.getCachedVideoAndAudioStreams = async () => {
				lookups++;
				return { videoFormats: [], audioFormats: [] };
			};
			try {
				for (const route of routes) {
					assert.equal((await get(route, {})).status, 401, route);
					assert.equal((await get(route, { cookie: 'password=wrong' })).status, 401, route);
				}
				assert.equal(lookups, 0);

				for (const route of routes) {
					assert.notEqual((await get(route, { cookie: `password=${PASSWORD}` })).status, 401, route);
				}
			} finally {
				YTDL.getCachedVideoAndAudioStreams = original;
			}
		});

		it('never serves files outside the download folder', async () => {
			fs.writeFileSync(path.join(PATHS.cacheDownloadsDir, '..', 'private.mp4'), 'private');
			for (const id of ['..%2Fprivate', '..%5Cprivate', '%2E%2E%2Fprivate', 'a%2F..%2F..%2Fprivate', '..']) {
				const res = await get(`/api/local-media/local/${id}`);
				assert.ok(res.status >= 400, `${id} got ${res.status}`);
				assert.notEqual(await res.text(), 'private');
			}
			assert.equal((await get('/api/local-media/local/..%2Fprivate')).status, 400);
		});

		it('rejects anything but YouTube ids and yt-dlp format ids', async () => {
			for (const route of [
				'/api/youtube/get-source?videoId=..%2Fprivate',
				'/api/youtube/get-mpd?videoId=--exec',
				`/api/youtube/get-mpd?videoId=${ID}x`,
				'/api/youtube/..%2Fprivate/137',
				`/api/youtube/${ID}/..%2F137`,
			]) assert.equal((await get(route)).status, 400, route);
		});
	});

	describe('ranges', () => {
		const CONTENT = '0123456789';

		before(async () => {
			for (const [id, content] of [['local-901', CONTENT], ['local-902', '']]) {
				const filePath = path.join(tmpDir, `${id}.mp4`);
				fs.writeFileSync(filePath, content);
				await VideoDatabase.createVideo({ id, title: id, gameId: '499973', thumbnail_url: '', length: 1, source_type: 'local', file_path: filePath });
			}
		});

		const read = async (range, id = 'local-901', method = 'GET') => {
			const res = await fetch(`${app.baseUrl}/api/local-media/local/${id}`, {
				method,
				headers: { authorization: PASSWORD, ...(range && { range }) },
				signal: globalThis.AbortSignal.timeout(2000),
			});
			return { status: res.status, range: res.headers.get('content-range'), length: res.headers.get('content-length'), body: await res.text() };
		};

		it('clamps the end and supports suffix ranges', async () => {
			for (const [range, start, end] of [
				['bytes=0-3', 0, 3],
				['bytes=4-', 4, 9],
				['bytes=9-9', 9, 9],
				['bytes=0-999', 0, 9],
				['bytes=5-10', 5, 9],
				['bytes=-4', 6, 9],
				['bytes=-999', 0, 9],
			]) {
				const body = CONTENT.slice(start, end + 1);
				assert.deepEqual(await read(range), { status: 206, range: `bytes ${start}-${end}/10`, length: String(body.length), body }, range);
			}
		});

		it('answers 416 when nothing overlaps', async () => {
			for (const range of ['bytes=10-', 'bytes=10-20', 'bytes=-0']) {
				const res = await read(range);
				assert.deepEqual([res.status, res.range], [416, 'bytes */10'], range);
			}
		});

		it('sends the whole file for invalid and multiple ranges', async () => {
			for (const range of ['bytes=5-2', 'bytes=abc', 'bytes=-', 'bytes=', 'items=0-3', 'bytes=0-1,4-5', 'bytes=1-2-3', 'bytes=1.5-3']) {
				assert.deepEqual(await read(range), { status: 200, range: null, length: '10', body: CONTENT }, range);
			}
		});

		it('handles empty files', async () => {
			assert.deepEqual(await read(undefined, 'local-902'), { status: 200, range: null, length: '0', body: '' });
			for (const range of ['bytes=0-', 'bytes=-4']) {
				const res = await read(range, 'local-902');
				assert.deepEqual([res.status, res.range], [416, 'bytes */0'], range);
			}
		});

		it('answers HEAD with the headers of the whole file and never opens it', async t => {
			const open = t.mock.method(fs, 'createReadStream');
			for (const range of [undefined, 'bytes=0-3']) {
				assert.deepEqual(await read(range, 'local-901', 'HEAD'), { status: 200, range: null, length: '10', body: '' });
			}
			assert.equal(open.mock.callCount(), 0);
		});
	});

	describe('clients that leave while their request is prepared', () => {
		// Hangs up while the endpoint waits for `method`, then lets it continue
		const leaveDuring = async (route, target, method, result) => {
			const reached = Promise.withResolvers();
			const resume = Promise.withResolvers();
			const stub = mock.method(target, method, async () => {
				reached.resolve();
				await resume.promise;
				return result;
			});
			const request = http.get(`${app.baseUrl}${route}`, { headers: { authorization: PASSWORD } }).on('error', () => {});
			try {
				await reached.promise;
				request.destroy();
				await sleep(200);
				resume.resolve();
				await sleep(200);
			} finally {
				stub.mock.restore();
			}
		};

		it('opens no local file for them', async () => {
			const file = path.join(tmpDir, 'left.mp4');
			fs.writeFileSync(file, 'video');
			const open = mock.method(fs, 'createReadStream');
			try {
				await leaveDuring('/api/local-media/local/local-1', VideoDatabase, 'tryGet', { file_path: file });
				assert.equal(open.mock.callCount(), 0);
			} finally {
				open.mock.restore();
			}
		});

		it('ends the request to YouTube', async () => {
			let upstream;
			// Never finishes by itself, like a long video
			const cdn = http.createServer((req, res) => {
				upstream = res;
				res.writeHead(200, { 'content-type': 'video/mp4' }).write('video');
			});
			await new Promise(resolve => { cdn.listen(0, '127.0.0.1', resolve); });
			try {
				await leaveDuring(`/api/youtube/${ID}/137`, YTDL, 'getStreamFormat', { url: `http://127.0.0.1:${cdn.address().port}/` });
				assert.equal(upstream.destroyed, true);
			} finally {
				cdn.closeAllConnections();
				cdn.close();
			}
		});
	});

	describe('player link', { timeout: 10_000 }, () => {
		const createKey = async () => (await app.api('POST', '/api/player-link')).data.key;
		const dropped = client => new Promise(resolve => { client.once('disconnect', resolve); });

		it('opens what the player needs and nothing else, also after a password change', async t => {
			t.mock.method(YTDL, 'getCachedVideoAndAudioStreams', async () => ({ videoFormats: [], audioFormats: [] }));
			const key = await createKey();
			assert.match(key, /^[\w-]{32}$/);
			assert.equal((await app.api('GET', '/api/settings')).data.player.key, key);
			Config.password = 'changed';

			const cookie = `player_key=${key}`;
			for (const [method, route] of [
				['GET', '/api/queue/current'],
				['GET', '/api/queue/fallback'],
				['POST', '/api/queue/next'],
				['GET', '/api/youtube/health'],
				['GET', `/api/youtube/get-source?videoId=${ID}`],
				['GET', `/api/youtube/get-mpd?videoId=${ID}`],
				['GET', `/api/youtube/${ID}/137`],
				['GET', `/api/local-media/local/${ID}`],
			]) {
				const res = await get(route, { cookie }, method);
				assert.notEqual(res.status, 401, `${method} ${route}`);
				assert.ok(!(await res.text()).includes(key), route);
				// OBS may still have the old password
				assert.notEqual((await get(route, { cookie: `password=${PASSWORD}; ${cookie}` }, method)).status, 401, `${method} ${route}`);
				for (const headers of [{}, { cookie: 'player_key=' }, { cookie: 'player_key=wrong' }]) {
					assert.equal((await get(route, headers, method)).status, 401, `${method} ${route}`);
				}
			}

			for (const [method, route] of [
				['GET', '/api/settings'],
				['POST', '/api/settings'],
				['POST', '/api/player-link'],
				['DELETE', '/api/player-link'],
				['GET', '/api/queue'],
				['DELETE', '/api/queue'],
				['DELETE', '/api/queue/0'],
				['PUT', '/api/queue/video'],
				['GET', '/api/history'],
				['GET', '/api/videos'],
				['GET', '/api/youtube/cookies'],
				['DELETE', '/api/youtube/cookies'],
				['POST', '/api/update/self'],
				['GET', '/auth/connect/twitch'],
			]) assert.equal((await get(route, { cookie }, method)).status, 401, `${method} ${route}`);
			for (const headers of [{ cookie: `password=${key}` }, { authorization: key }]) {
				assert.equal((await get('/api/settings', headers)).status, 401);
			}
		});

		it('lets its socket report, but not control or see the queue', async () => {
			const playerKey = await createKey();
			const [player, dashboard] = [await connect({ auth: { playerKey } }), await connect()];
			const [seen, heard] = [[], []];
			player.onAny(event => seen.push(event));
			dashboard.onAny(event => heard.push(event));

			for (const [event, value] of [['skip_video'], ['refresh_video'], ['set_video_time', 5]]) player.emit(event, value);
			const last = new Promise(resolve => { dashboard.once('update_playing_state', resolve); });
			player.emit('update_playing_state', true);
			await last;
			assert.deepEqual(heard, ['update_playing_state']);

			const update = new Promise(resolve => { dashboard.once('queue_history_update', resolve); });
			Socket.broadcastQueueHistoryUpdate();
			await update;
			const refresh = new Promise(resolve => { player.once('refresh_video', resolve); });
			dashboard.emit('refresh_video');
			await refresh;
			assert.deepEqual(seen, ['refresh_video']);
		});

		it('ends with a new link or a deleted one, also without a password, but not with a new password', async () => {
			const old = await createKey();
			const player = await connect({ auth: { playerKey: old } });
			Config.password = 'changed';
			Config.passwordEnabled = false;
			await sleep(50);
			assert.equal(player.connected, true);

			let end = dropped(player);
			const playerKey = await createKey();
			await end;
			assert.notEqual(playerKey, old);
			await assert.rejects(connect({ auth: { playerKey: old } }), /Unauthorized/);

			end = dropped(await connect({ auth: { playerKey } }));
			await app.api('DELETE', '/api/player-link');
			await end;
			for (const key of [playerKey, '', null, {}]) await assert.rejects(connect({ auth: { playerKey: key } }), /Unauthorized/);
		});
	});

	describe('password forms', () => {
		const login = headers => fetch(`${app.baseUrl}/auth`, { method: 'POST', headers });

		it('accepts the encoded and the raw password in header, cookie and socket', async () => {
			for (const password of ['p@ss word', 'pass; 100%41"+&', 'пароль 日本 €']) {
				Config.password = password;
				const encoded = encodeURIComponent(password);

				assert.equal((await get('/api/games', { cookie: `password=${encoded}` })).status, 200, password);
				assert.equal((await get('/api/games', { authorization: encoded })).status, 200, password);
				assert.equal((await login({ authorization: encoded })).status, 200, password);
				await connect({ auth: { password } });
			}

			Config.password = 'p@ss 100%41';
			assert.equal((await get('/api/games', { authorization: 'p@ss 100%41' })).status, 200);
			assert.equal((await login({ authorization: 'p@ss 100%41' })).status, 200);
			assert.equal((await login({ authorization: 'p@ss 100A' })).status, 401);
		});

		it('answers malformed percent-encoding with 401', async () => {
			for (const value of ['%', '%zz', '%E0%A4%A']) {
				assert.equal((await get('/api/games', { cookie: `password=${value}` })).status, 401);
				assert.equal((await get('/api/games', { authorization: value })).status, 401);
				assert.equal((await login({ authorization: value })).status, 401);
			}
		});
	});

	describe('other websites', () => {
		const post = headers => get('/api/queue/next', headers, 'POST');

		it('sends no CORS headers', async () => {
			const headers = { authorization: PASSWORD, origin: 'http://evil.example' };
			assert.equal((await get('/api/settings', headers)).headers.get('access-control-allow-origin'), null);
			const preflight = await get('/api/settings', { ...headers, 'access-control-request-method': 'POST' }, 'OPTIONS');
			assert.equal(preflight.headers.get('access-control-allow-origin'), null);
		});

		it('rejects changes and sockets from other origins, also with the password disabled', async () => {
			Config.passwordEnabled = false;
			for (const headers of [
				{ origin: 'http://evil.example' },
				{ origin: 'null' },
				{ origin: 'file://' },
				{ origin: 'http://127.0.0.1:1' },
				{ 'origin': app.baseUrl, 'sec-fetch-site': 'cross-site' },
				{ 'origin': app.baseUrl, 'sec-fetch-site': 'same-site' },
				{ 'origin': 'https://tv.example:8443', 'x-forwarded-host': 'tv.example' },
			]) {
				const res = await post(headers);
				assert.equal(res.status, 403, JSON.stringify(headers));
				assert.deepEqual(await res.json(), { status: 'error', message: 'Requests from other websites are not allowed' });

				for (const transport of ['websocket', 'polling']) {
					await assert.rejects(connect({ extraHeaders: headers, transports: [transport] }), undefined, `${transport} ${JSON.stringify(headers)}`);
				}
			}
		});

		it('accepts its own pages, reverse proxies and clients that are no browser', async () => {
			for (const headers of [
				{},
				{ origin: app.baseUrl },
				{ 'origin': app.baseUrl, 'sec-fetch-site': 'same-origin' },
				{ 'sec-fetch-site': 'none' },
				{ 'origin': 'https://tv.example', 'x-forwarded-host': 'tv.example' },
				{ 'origin': 'https://tv.example', 'x-forwarded-host': 'TV.example:443, proxy.local' },
				{ 'origin': 'http://tv.example', 'x-forwarded-host': 'tv.example:80' },
			]) {
				assert.notEqual((await post({ authorization: PASSWORD, ...headers })).status, 403, JSON.stringify(headers));
				await connect({ extraHeaders: headers });
			}
		});

		it('keeps the redirect back from Twitch and Google working', async () => {
			const res = await get('/auth/connect/twitch/callback?error=denied', { 'cookie': `password=${PASSWORD}`, 'sec-fetch-site': 'cross-site' });
			assert.equal(res.status, 200);
			assert.match(await res.text(), /denied/);
		});
	});

	describe('sockets', { timeout: 5000 }, () => {
		it('keeps an OBS incident until it is resolved, and tells everyone', async () => {
			const [player, dashboard] = [await connect(), await connect()];
			const nextState = () => new Promise(resolve => { dashboard.once('obs_state', resolve); });

			let state = nextState();
			player.emit('obs_player', { level: 5, scenes: ['TV', 'Broken'] });
			assert.deepEqual((await state).player, { level: 5, scenes: ['TV', 'Broken'] });

			state = nextState();
			player.emit('obs_stuck', 'TV');
			assert.equal((await state).incident.scene, 'TV');

			// The scene to return to is the first one, and fixing the problem may take a server restart
			player.emit('obs_stuck', 'Broken');
			state = nextState();
			player.disconnect();
			assert.equal((await state).player, null);
			Config.load();
			assert.equal(Config.data.obs.incident.scene, 'TV');

			state = nextState();
			dashboard.emit('obs_resolve');
			assert.equal((await state).incident, null);
		});

		it('ignores bad messages without crashing or passing them on', async () => {
			const crashes = [];
			const onCrash = error => crashes.push(error);
			process.on('uncaughtException', onCrash);
			process.on('unhandledRejection', onCrash);
			try {
				const [sender, receiver] = [await connect(), await connect()];
				const received = [];
				receiver.onAny((event, ...args) => received.push([event, ...args]));

				const update = { time: 1, length: 10 };
				const bad = {
					playback_update: [undefined, null, 'x', 5, [], {}, { ...update, time: '1' }, { ...update, time: null }, { ...update, time: -1 }, { ...update, length: {} }, { ...update, playId: {} }, { ...update, isPlaying: 'yes' }, { ...update, isObs: 1 }],
					set_video_time: [undefined, null, '5', {}, NaN, -1, Infinity],
					obs_player: [undefined, null, {}, { level: 6, scenes: [] }, { level: 5, scenes: [1] }],
					obs_stuck: [undefined, null, '', {}],
					obs_stream: [undefined, null, 'x', {}],
					update_playing_state: [undefined, null, 'false', 0, {}],
					update_video_length: [undefined, null, 'x', {}, { id: {}, length: 5 }, { id: 'a', length: '5' }, { id: 'a', length: -1 }, { id: 'a', length: null }],
				};
				for (const [event, messages] of Object.entries(bad)) {
					sender.emit(event);
					sender.emit(event, () => {});
					for (const message of messages) sender.emit(event, message);
				}

				// Messages arrive in order, so the first thing the other side hears must be this one
				const last = new Promise(resolve => { receiver.once('set_video_time', resolve); });
				sender.emit('playback_update', { ...update, isPlaying: true, extra: 'dropped' });
				sender.emit('set_video_time', 7.5);
				assert.equal(await last, 7.5);
				assert.deepEqual(received, [
					['update_dashboard', { ...update, isPlaying: true }],
					['set_video_time', 7.5],
				]);
				assert.deepEqual(crashes, []);
			} finally {
				process.off('uncaughtException', onCrash);
				process.off('unhandledRejection', onCrash);
			}
		});

		for (const transport of ['websocket', 'polling']) {
			it(`drops sockets with an old password, and the browser that changed it reconnects by itself (${transport})`, async () => {
				// Like the web interface, which reads the cookie for every connection attempt
				let cookie = PASSWORD;
				const browser = await connect({ auth: cb => cb({ password: cookie }), reconnection: true, reconnectionDelay: 200, randomizationFactor: 0, transports: [transport] });
				const stranger = await connect({ transports: [transport] });
				const dropped = [browser, stranger].map(client => new Promise(resolve => { client.once('disconnect', resolve); }));

				assert.equal((await app.api('POST', '/api/settings', { password: 'new password' })).code, 200);
				cookie = 'new password';
				await Promise.all(dropped);
				assert.equal(browser.active, true);
				if (!browser.connected) await new Promise(resolve => { browser.once('connect', resolve); });
				assert.equal(stranger.connected, false);
			});
		}

		it('keeps the old password valid until the response is ready, so the browser cannot reconnect too early', async t => {
			Config.updateCheckEnabled = false;
			let duringCheck;
			t.mock.method(UpdateChecker, 'check', async () => { duringCheck = Config.isAuthorized(PASSWORD); });
			await app.api('POST', '/api/settings', { password: 'new password', update_check_enabled: true });
			assert.equal(duringCheck, true);
			assert.equal(Config.isAuthorized(PASSWORD), false);
		});

		it('drops sockets when the password is enabled or changed in config.json, and keeps valid ones', async () => {
			Config.passwordEnabled = false;
			const valid = await connect();
			const without = await connect({ auth: {} });
			const enabled = new Promise(resolve => { without.once('disconnect', resolve); });
			Config.passwordEnabled = true;
			await enabled;

			Config.maxVideoQuality = 720;
			await sleep(50);
			assert.equal(valid.connected, true);

			const changed = new Promise(resolve => { valid.once('disconnect', resolve); });
			fs.writeFileSync(PATHS.config, JSON.stringify({ ...Config.data, password: 'edited' }));
			Config.load();
			await changed;
		});
	});

	it('lets the current video go on until the next one is ready, and counts impatient clicks once', { timeout: 5000 }, async t => {
		const ready = Promise.withResolvers();
		t.mock.method(VideoQueue, 'prepareNextVideo', () => ready.promise);
		const [dashboard, player] = [await connect(), await connect()];
		const events = [];
		player.onAny(event => events.push(event));

		dashboard.emit('skip_video');
		dashboard.emit('skip_video');
		dashboard.emit('refresh_video');
		await new Promise(resolve => { player.once('refresh_video', resolve); });
		assert.deepEqual(events, ['refresh_video']);
		// The one who clicked gets the message too
		assert.equal(await new Promise(resolve => { dashboard.once('skip_preparing', resolve); }), true);

		ready.resolve();
		await new Promise(resolve => { player.once('skip_video', resolve); });
		// Ready at once this time, so there is nothing to announce
		dashboard.emit('skip_video');
		await new Promise(resolve => { player.once('skip_video', resolve); });
		assert.deepEqual(events, ['refresh_video', 'skip_preparing', 'skip_preparing', 'skip_video', 'skip_preparing', 'skip_video']);
	});

	describe('settings', () => {
		it('controls OBS and sends messages only after the user turned it on', () => {
			const { obs, notifications } = Config.getDefaultData();
			for (const [key, value] of Object.entries({ ...obs, ...notifications })) {
				if (typeof value === 'boolean') assert.equal(value, false, key);
			}
		});

		it('stores only values of the right type', async () => {
			const saved = JSON.stringify(Config.data);
			for (const body of [
				{ password_enabled: 'false' },
				{ twitch_enabled: 'true' },
				{ local_media_fallback: 1 },
				{ max_video_quality: 999 },
				{ max_video_quality: '720' },
				{ prefetch_queue_amount: '3' },
				{ prefetch_queue_amount: 1.5 },
				{ password: 12345 },
				{ obs: { restart_enabled: 'true' } },
				{ obs: { restart_minutes: -1 } },
				{ obs: { restart_pause_seconds: 0 } },
				{ obs: { restart_max_wait_minutes: null } },
				{ obs: { incident: { scene: 'x' } } },
				{ notifications: { discord_webhook_url: 'http://192.168.0.1/api/webhooks/1/a' } },
				{ notifications: { discord_webhook_url: 'https://discord.com.evil.com/api/webhooks/1/a' } },
				{ notifications: { last_version: 'v9' } },
				{ notifications: { ping_id: '@everyone' } },
				{ notifications: { ping_id: 5 } },
				{ notifications: { ping_type: 'everyone' } },
			]) assert.equal((await app.api('POST', '/api/settings', body)).code, 400, JSON.stringify(body));
			assert.equal(JSON.stringify(Config.data), saved);
		});

		it('accepts what the web interface sends', async () => {
			const { code } = await app.api('POST', '/api/settings', {
				title_replacement: '{{videoTitle}}',
				twitch_enabled: false,
				youtube_enabled: false,
				youtube_title_replacement: '{{videoTitle}}',
				youtube_client_id: '',
				youtube_client_secret: '',
				client_id: '',
				client_secret: '',
				use_random_playlist: true,
				use_entire_random_playlist: false,
				max_video_quality: 1440,
				prefetch_queue_amount: 2,
				youtube_playback_mode: 'stream',
				local_media_fallback: true,
				local_base_paths: ['/videos'],
				obs: {
					restart_enabled: true, restart_minutes: 1450, restart_pause_seconds: 60, restart_wait_enabled: true, restart_max_wait_minutes: 60,
					auto_start_enabled: true, fallback_enabled: true, fallback_scene: 'Broken', auto_resolve_enabled: true,
				},
				notifications: { discord_enabled: false, discord_webhook_url: '', ping_enabled: true, ping_type: 'role', ping_id: '123456789012345678', ping_fallback: true, ping_stream: true, ping_youtube: true, ping_update: true, fallback: true, stream: true, youtube: true, update: true },
				password_enabled: true,
				update_check_enabled: true,
			});
			assert.equal(code, 200);
			assert.equal(Config.maxVideoQuality, 1440);
			assert.equal(Config.prefetchQueueAmount, 2);
		});
	});
});
