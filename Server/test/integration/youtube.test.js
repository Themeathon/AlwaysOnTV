import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

import { fakeCommand, NEEDS_SHELL, PASSWORD, startApp, tmpDir } from '../helpers/app.js';

const { default: Config } = await import('../../src/utils/Config.js');
const { PATHS } = await import('../../src/utils/Paths.js');
const { default: DownloadManager } = await import('../../src/utils/ytdl/DownloadManager.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');
const { default: PlaybackHealth } = await import('../../src/utils/ytdl/PlaybackHealth.js');
const { default: SegmentCache } = await import('../../src/utils/ytdl/SegmentCache.js');

const ID = 'dQw4w9WgXcQ';
// How <video> and dash.js requests carry the password
const AUTH = { cookie: `password=${PASSWORD}` };
const COOKIES = `.youtube.com\tTRUE\t/\tTRUE\t${Math.round(Date.now() / 1000) + 86400}\tSID\tsecret-value\n`;

function box(type, size) {
	const buffer = Buffer.alloc(size);
	buffer.writeUInt32BE(size, 0);
	buffer.write(type, 4, 'ascii');
	return buffer;
}

const MEDIA = Buffer.concat([box('ftyp', 24), box('moov', 32), box('sidx', 20), Buffer.alloc(1_000_000, 7)]);

describe('YouTube endpoints', () => {
	let app;
	let cdn;
	let cdnRequests;
	let failNext = 0;
	const jsonPath = path.join(tmpDir, 'yt-dlp.json');

	before(async () => {
		app = await startApp();

		// Stands in for googlevideo.com
		cdn = http.createServer((req, res) => {
			cdnRequests.push(req);
			if (failNext > 0) {
				failNext--;
				res.writeHead(403).end('denied');
				return;
			}
			const [, start, end] = req.headers.range?.match(/bytes=(\d+)-(\d*)/) ?? [];
			const body = MEDIA.subarray(Number(start ?? 0), end ? Number(end) + 1 : undefined);
			res.writeHead(start ? 206 : 200, {
				'content-type': 'video/mp4',
				'content-length': body.length,
				'accept-ranges': 'bytes',
				'x-internal': 'hidden',
				...(start && { 'content-range': `bytes ${start}-${Number(start) + body.length - 1}/${MEDIA.length}` }),
			}).end(body);
		});
		await new Promise(resolve => { cdn.listen(0, '127.0.0.1', resolve); });
		const url = `http://127.0.0.1:${cdn.address().port}`;

		const format = (id, extra) => ({ format_id: id, protocol: 'https', ext: 'mp4', url: `${url}/${id}`, tbr: 100, vcodec: 'none', acodec: 'none', ...extra });
		fs.writeFileSync(jsonPath, JSON.stringify({
			title: 'From yt-dlp',
			duration: 212,
			thumbnails: [{ url: 'https://example.com/small.jpg' }, { url: 'https://example.com/big.jpg' }],
			formats: [
				format('136', { vcodec: 'avc1.4d401f', width: 1280, height: 720, fps: 30 }),
				format('137', { vcodec: 'avc1.640028', width: 1920, height: 1080, fps: 30 }),
				format('140', { ext: 'm4a', acodec: 'mp4a.40.2', abr: 128 }),
			],
		}));

		fakeCommand('yt-dlp', `
case "$1" in
	--version) echo 2099.01.01 ;;
	-J) [ -f "${tmpDir}/bot" ] && { echo "ERROR: Sign in to confirm you're not a bot" >&2; exit 1; }; cat "${jsonPath}" ;;
	*) while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; shift; done; printf downloaded > "$(echo "$out" | sed 's/%(ext)s/mp4/')" ;;
esac`);
	});

	beforeEach(() => {
		cdnRequests = [];
		failNext = 0;
		for (const cache of [YTDL.info_cache, YTDL.stream_cache, YTDL.manifest_cache, YTDL.manifest_formats]) cache.entries.clear();
		SegmentCache.entries.clear();
		PlaybackHealth.reset();
		fs.rmSync(path.join(tmpDir, 'bot'), { force: true });
	});

	after(async () => {
		cdn.closeAllConnections();
		cdn.close();
		await app.stop();
	});

	const stream = (formatId, range) => fetch(`${app.baseUrl}/api/youtube/${ID}/${formatId}`, { headers: { ...AUTH, ...(range && { range }) } });

	it('builds a DASH manifest at the requested quality and reuses it from the cache', NEEDS_SHELL, async () => {
		const mpd = async quality => {
			const res = await fetch(`${app.baseUrl}/api/youtube/get-mpd?videoId=${ID}&videoQuality=${quality}`, { headers: AUTH });
			assert.equal(res.status, 200);
			assert.match(res.headers.get('content-type'), /application\/dash\+xml/);
			return res.text();
		};
		const hd = await mpd(1080);
		assert.match(hd, /<BaseURL>dQw4w9WgXcQ\/137<\/BaseURL>/);
		assert.match(hd, /<BaseURL>dQw4w9WgXcQ\/140<\/BaseURL>/);
		assert.match(hd, /PT212S/);
		assert.match(await mpd(720), /dQw4w9WgXcQ\/136/);

		const requests = cdnRequests.length;
		assert.equal(await mpd(1080), hd);
		assert.equal(cdnRequests.length, requests);
	});

	it('proxies byte ranges unchanged and hides upstream headers', NEEDS_SHELL, async () => {
		const res = await stream('137', 'bytes=100-299');
		assert.equal(res.status, 206);
		assert.equal(res.headers.get('content-range'), `bytes 100-299/${MEDIA.length}`);
		assert.equal(res.headers.get('content-length'), '200');
		assert.equal(res.headers.get('x-internal'), null);
		assert.deepEqual(Buffer.from(await res.arrayBuffer()), MEDIA.subarray(100, 300));
	});

	it('resolves fresh stream URLs once after a 403, then gives up with 502', NEEDS_SHELL, async () => {
		failNext = 1;
		assert.equal((await stream('137', 'bytes=0-9')).status, 206);
		assert.equal(cdnRequests.length, 2);

		failNext = 2;
		assert.equal((await stream('137', 'bytes=0-9')).status, 502);
	});

	it('answers 404 for a format the video does not have', NEEDS_SHELL, async () => {
		assert.equal((await stream('999')).status, 404);
	});

	it('serves the first seconds of a warmed video without asking YouTube', NEEDS_SHELL, async () => {
		await YTDL.warmVideo(ID, 1080);
		cdnRequests = [];
		const res = await stream('137', 'bytes=0-99');
		assert.equal(res.status, 206);
		assert.deepEqual(Buffer.from(await res.arrayBuffer()), MEDIA.subarray(0, 100));
		assert.equal(cdnRequests.length, 0);
	});

	it('returns the largest thumbnail every time, also when the lookup is cached', async () => {
		YTDL.info_cache.set(ID, {
			videoDetails: { videoId: ID, title: 'Cached', thumbnails: [{ url: 'small' }, { url: 'big' }], lengthSeconds: 5, age_restricted: false },
		});
		for (let i = 0; i < 3; i++) {
			const { data } = await app.api('POST', '/api/youtube/get-video', { videoId: ID });
			assert.deepEqual(data, { id: ID, title: 'Cached', thumbnail_url: 'big', length: 5, age_restricted: false });
		}
		const { data } = await app.api('POST', '/api/youtube/get-video', { videoId: ID, all: true });
		assert.deepEqual(data.videoDetails.thumbnails.map(t => t.url), ['small', 'big']);

		const added = await app.api('PUT', '/api/videos', { videoId: ID, gameId: '499973' });
		assert.equal(added.data.video.thumbnail_url, 'big');
	});

	it('previews a YouTube playlist without its videos', async () => {
		const original = YTDL.getPlaylistData;
		YTDL.getPlaylistData = async id => ({ id, info: { title: 'Mix', total_items: 2, thumbnails: [{ url: 't' }] }, items: [{ id: 'a' }, { id: 'b' }] });
		try {
			const { data } = await app.api('POST', '/api/youtube/get-playlist', { playlistId: 'PL123456789012345678' });
			assert.deepEqual(data, { id: 'PL123456789012345678', title: 'Mix', videoCount: 2, thumbnail_url: 't', videos: [] });
		} finally {
			YTDL.getPlaylistData = original;
		}
	});

	it('downloads a video, serves the file, and cleans it up', NEEDS_SHELL, async () => {
		const source = async () => (await app.api('GET', `/api/youtube/get-source?videoId=${ID}`)).data;
		assert.equal((await source()).type, 'dash');

		await DownloadManager.downloadVideo(ID, 720);
		const file = await source();
		assert.deepEqual(file, { type: 'file', path: `local-media/local/${ID}` });
		assert.equal(await (await fetch(`${app.baseUrl}/api/${file.path}`, { headers: AUTH })).text(), 'downloaded');

		DownloadManager.cleanStaleCache([ID]);
		assert.equal(DownloadManager.isDownloaded(ID), true);
		DownloadManager.cleanStaleCache([]);
		assert.equal((await source()).type, 'dash');
	});

	it('reports a bot check through the health endpoint', NEEDS_SHELL, async () => {
		fs.writeFileSync(path.join(tmpDir, 'bot'), '');
		assert.equal((await fetch(`${app.baseUrl}/api/youtube/get-mpd?videoId=${ID}`, { headers: AUTH })).status, 500);
		const { data } = await app.api('GET', '/api/youtube/health');
		assert.equal(data.playback.state, 'bot_check');
		assert.equal(data.ytdlp_source, 'system');
		assert.equal(data.local_media_fallback, Config.localMediaFallback);
	});

	it('saves, reports and deletes cookies without returning their values', async () => {
		assert.equal((await app.api('GET', '/api/youtube/cookies')).data.state, 'missing');
		assert.equal((await app.api('PUT', '/api/youtube/cookies', { content: 'nonsense' })).code, 400);

		const saved = await app.api('PUT', '/api/youtube/cookies', { content: COOKIES });
		assert.equal(saved.data.state, 'valid');
		assert.equal(JSON.stringify(saved).includes('secret-value'), false);
		if (process.platform !== 'win32') assert.equal(fs.statSync(PATHS.cookies).mode & 0o777, 0o600);

		assert.equal((await app.api('DELETE', '/api/youtube/cookies')).data.state, 'missing');
	});

	it('reports yt-dlp and leaves a system install alone on update', NEEDS_SHELL, async () => {
		const expected = { version: '2099.01.01', source: 'system', supported: true, updating: false };
		assert.deepEqual((await app.api('GET', '/api/youtube/yt-dlp')).data, expected);
		assert.deepEqual((await app.api('POST', '/api/youtube/yt-dlp/update')).data, expected);
	});
});
