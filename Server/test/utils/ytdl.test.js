import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

import { Innertube } from 'youtubei.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-ytdl-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const {
	COOKIES_PATH,
	deleteCookies,
	getCookieHeader,
	getCookieStatus,
	hasCookies,
	parseCookies,
	resetCookieCache,
	withCookies,
	withTabs,
	writeCookies,
} = await import('../../src/utils/ytdl/Cookies.js');
const { buildManifest, parseMp4, parseWebm, probeRanges } = await import('../../src/utils/ytdl/DashManifest.js');
const { default: DownloadManager } = await import('../../src/utils/ytdl/DownloadManager.js');
const { default: YTDL } = await import('../../src/utils/ytdl/index.js');
const { default: PlaybackHealth } = await import('../../src/utils/ytdl/PlaybackHealth.js');
const { default: SegmentCache } = await import('../../src/utils/ytdl/SegmentCache.js');
const { default: YTDlpParser } = await import('../../src/utils/ytdl/YTDlpParser.js');

function ebmlElement(idBytes, payload) {
	assert.ok(payload.length < 127, 'Helper supports 1-byte EBML payload sizes');
	return Buffer.concat([Buffer.from(idBytes), Buffer.from([0x80 | payload.length]), payload]);
}

function mp4Box(type, payload) {
	const header = Buffer.alloc(8);
	header.writeUInt32BE(8 + payload.length, 0);
	header.write(type, 4, 'ascii');
	return Buffer.concat([header, payload]);
}

function mp4Box64(type, payload) {
	const header = Buffer.alloc(16);
	header.writeUInt32BE(1, 0);
	header.write(type, 4, 'ascii');
	header.writeBigUInt64BE(BigInt(16 + payload.length), 8);
	return Buffer.concat([header, payload]);
}

describe('YTDL helpers', () => {
	after(() => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('YTDL static helpers', () => {
		it('extracts video and playlist IDs from raw IDs and URLs', () => {
			assert.equal(YTDL.extractID('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
			assert.equal(YTDL.extractID('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42'), 'dQw4w9WgXcQ');
			assert.equal(YTDL.extractID('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
			assert.equal(YTDL.extractID('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');

			const plId = 'PL1234567890abcdefghij';
			assert.equal(YTDL.extractID(plId, 'playlist'), plId);
			assert.equal(YTDL.extractID(`https://www.youtube.com/playlist?list=${plId}`, 'playlist'), plId);
			assert.equal(YTDL.extractID('', 'video'), '');
		});

		it('converts duration strings to seconds and handles non-numeric badges', () => {
			assert.equal(YTDL.durationStringToSeconds('0:45'), 45);
			assert.equal(YTDL.durationStringToSeconds('12:34'), 754);
			assert.equal(YTDL.durationStringToSeconds('1:02:03'), 3723);
			assert.equal(YTDL.durationStringToSeconds('LIVE'), 0);
			assert.equal(YTDL.durationStringToSeconds('SHORTS'), 0);
			assert.equal(YTDL.durationStringToSeconds('abc:def'), 0);
			assert.equal(YTDL.durationStringToSeconds(null), 0);
		});

		it('maps playlist videos without a picture to an empty thumbnail, which the database requires', async t => {
			t.mock.method(YTDL, 'getPlaylistData', async () => ({
				items: [
					{ id: 'aaaaaaaaaaa', thumbnails: [] },
					{ id: 'bbbbbbbbbbb', content_image: { image: [{}] } },
					{ id: 'ccccccccccc' },
					{ id: 'ddddddddddd', thumbnails: [{ url: 'picture' }] },
				],
			}));
			const { videos } = await YTDL.getPlaylist('PL1234567890abcdefghij');
			assert.deepEqual(videos.map(video => video.thumbnail_url), ['', '', '', 'picture']);
		});

		it('selects best video/audio respecting quality ceiling, codec priority, and audio preferences', () => {
			const videoFormats = [
				{ format_id: '4k', width: 3840, height: 2160, fps: 60, vcodec: 'vp9', tbr: 20000 },
				{ format_id: '1080-vp9', width: 1920, height: 1080, fps: 60, vcodec: 'vp9', tbr: 5000 },
				{ format_id: '1080-avc', width: 1920, height: 1080, fps: 60, vcodec: 'avc1.64002a', tbr: 4500 },
				{ format_id: '720-avc', width: 1280, height: 720, fps: 30, vcodec: 'avc1.4d401f', tbr: 2000 },
			];
			const audioFormats = [
				{ format_id: 'aud-hi', abr: 160, language_preference: 0, acodec: 'opus' },
				{ format_id: 'aud-pref', abr: 128, language_preference: 10, acodec: 'mp4a.40.2' },
			];

			const best1080 = YTDL.getBestVideoAndAudio({ videoFormats, audioFormats }, 1080);
			assert.equal(best1080.video.format_id, '1080-avc');
			assert.equal(best1080.audio.format_id, 'aud-pref');

			const best720 = YTDL.getBestVideoAndAudio({ videoFormats, audioFormats }, 720);
			assert.equal(best720.video.format_id, '720-avc');

			// Falls back to lowest when all exceed ceiling
			const best360 = YTDL.getBestVideoAndAudio({ videoFormats, audioFormats }, 360);
			assert.equal(best360.video.format_id, '720-avc');
		});
	});

	describe('Cookies', () => {
		beforeEach(() => {
			deleteCookies();
			resetCookieCache();
		});

		it('repairs space-separated cookie lines with withTabs and parses #HttpOnly_ entries', () => {
			const input = [
				'# Netscape HTTP Cookie File',
				'.youtube.com TRUE / TRUE 2000000000 SID abc123',
				'#HttpOnly_.youtube.com TRUE / TRUE 2000000000 HSID def456',
				'# regular comment stays untouched',
			].join('\n');

			const fixed = withTabs(input);
			const lines = fixed.split('\n');
			assert.equal(lines[0], '# Netscape HTTP Cookie File');
			assert.equal(lines[1], '.youtube.com\tTRUE\t/\tTRUE\t2000000000\tSID\tabc123');
			assert.equal(lines[2], '#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t2000000000\tHSID\tdef456');
			assert.equal(lines[3], '# regular comment stays untouched');

			const parsed = parseCookies(fixed);
			assert.equal(parsed.length, 2);
			assert.deepEqual(parsed[0], { domain: 'youtube.com', secure: true, expires: 2000000000, name: 'SID', value: 'abc123' });
			assert.equal(parsed[1].name, 'HSID');
		});

		it('validates writeCookies, prepends Netscape header, and enforces domain/secure/expiry filtering', () => {
			assert.throws(() => writeCookies('not a cookie file'), /No cookies found/i);
			assert.throws(
				() => writeCookies('.example.com\tTRUE\t/\tFALSE\t0\tfoo\tbar'),
				/No youtube\.com cookies found/i,
			);

			const future = Math.floor(Date.now() / 1000) + 3600;
			const past = Math.floor(Date.now() / 1000) - 3600;
			const raw = [
				`.youtube.com\tTRUE\t/\tTRUE\t${future}\tSID\tsecret-sid`,
				'.youtube.com\tTRUE\t/\tFALSE\t0\tPREF\tsession-pref',
				`.youtube.com\tTRUE\t/\tFALSE\t${past}\tOLD\texpired-val`,
			].join('\n');

			writeCookies(raw);
			resetCookieCache();

			const diskText = fs.readFileSync(COOKIES_PATH, 'utf8');
			assert.ok(diskText.startsWith('# Netscape HTTP Cookie File\n'));
			assert.equal(hasCookies(), true);

			assert.equal(getCookieHeader('https://www.youtube.com/watch'), 'SID=secret-sid; PREF=session-pref');
			assert.equal(getCookieHeader('http://www.youtube.com/watch'), 'PREF=session-pref');
			assert.equal(getCookieHeader('https://example.com/'), '');

			assert.deepEqual(
				withCookies({ 'x-test': '1' }, 'https://www.youtube.com/'),
				{ 'x-test': '1', 'cookie': 'SID=secret-sid; PREF=session-pref' },
			);
			assert.deepEqual(
				withCookies({ 'x-test': '1' }, 'https://example.com/'),
				{ 'x-test': '1' },
			);
		});

		it('reports cookie statuses (missing, logged_out, expired, valid) without leaking values', () => {
			assert.equal(getCookieStatus().state, 'missing');

			const future = Math.floor(Date.now() / 1000) + 3600;
			const past = Math.floor(Date.now() / 1000) - 3600;

			writeCookies(`.youtube.com\tTRUE\t/\tFALSE\t${future}\tPREF\tval`);
			resetCookieCache();
			assert.equal(getCookieStatus().state, 'logged_out');

			writeCookies(`.youtube.com\tTRUE\t/\tTRUE\t${past}\tSID\tsecret-val`);
			resetCookieCache();
			assert.equal(getCookieStatus().state, 'expired');

			writeCookies(`.youtube.com\tTRUE\t/\tTRUE\t${future}\tSID\tsecret-val`);
			resetCookieCache();
			const status = getCookieStatus();
			assert.equal(status.state, 'valid');
			assert.equal(status.count, 1);
			assert.equal(status.file_exists, true);
			assert.equal(status.expires_at, future);
			assert.equal('value' in status.cookies[0], false);

			deleteCookies();
			resetCookieCache();
			assert.equal(hasCookies(), false);
		});
	});

	describe('PlaybackHealth', () => {
		it('transitions ok -> failing at 3 failures, tracks bot checks, and resets cleanly', () => {
			PlaybackHealth.reset();
			assert.equal(PlaybackHealth.state, 'ok');

			PlaybackHealth.recordFailure('err 1');
			PlaybackHealth.recordFailure('err 2');
			assert.equal(PlaybackHealth.state, 'ok');

			PlaybackHealth.recordFailure('err 3');
			assert.equal(PlaybackHealth.state, 'failing');
			assert.equal(PlaybackHealth.toJSON().last_error, 'err 3');

			PlaybackHealth.recordBotCheck(true);
			assert.equal(PlaybackHealth.state, 'bot_check');
			assert.equal(PlaybackHealth.toJSON().bot_check_with_cookies, true);

			PlaybackHealth.recordSuccess();
			assert.deepEqual(PlaybackHealth.toJSON(), {
				state: 'ok',
				bot_check_with_cookies: false,
				failures: 0,
				last_error: null,
			});
		});
	});

	describe('DashManifest', () => {
		it('parses synthetic WebM EBML/Segment/Cues buffers and rejects invalid inputs', () => {
			const header = ebmlElement([0x1A, 0x45, 0xDF, 0xA3], Buffer.alloc(4));
			const info = ebmlElement([0x15, 0x49, 0xA9, 0x66], Buffer.alloc(3));
			const cues = ebmlElement([0x1C, 0x53, 0xBB, 0x6B], Buffer.alloc(6));
			const segment = ebmlElement([0x18, 0x53, 0x80, 0x67], Buffer.concat([info, cues]));
			const webm = Buffer.concat([header, segment]);

			const cuesStart = header.length + 5 + info.length;
			const ranges = parseWebm(webm);
			assert.deepEqual(ranges, {
				init: [0, cuesStart - 1],
				index: [cuesStart, webm.length - 1],
			});

			// Invalid header
			assert.throws(() => parseWebm(ebmlElement([0x1F, 0x43, 0xB6, 0x75], Buffer.alloc(2))), /Not a WebM file/);

			// Missing segment
			assert.throws(
				() => parseWebm(Buffer.concat([header, ebmlElement([0x15, 0x49, 0xA9, 0x66], Buffer.alloc(2))])),
				/WebM segment not found/,
			);

			// Cluster before Cues
			const cluster = ebmlElement([0x1F, 0x43, 0xB6, 0x75], Buffer.alloc(2));
			assert.throws(
				() => parseWebm(Buffer.concat([header, ebmlElement([0x18, 0x53, 0x80, 0x67], cluster)])),
				/Cues not found/,
			);
		});

		it('parses synthetic MP4 moov/sidx buffers including 64-bit extended box sizes', () => {
			const ftyp = mp4Box('ftyp', Buffer.alloc(16));
			const moov = mp4Box('moov', Buffer.alloc(24));
			const sidx = mp4Box('sidx', Buffer.alloc(12));
			const mp4 = Buffer.concat([ftyp, moov, sidx]);

			assert.deepEqual(parseMp4(mp4), {
				init: [0, ftyp.length + moov.length - 1],
				index: [ftyp.length + moov.length, mp4.length - 1],
			});

			const moov64 = mp4Box64('moov', Buffer.alloc(20));
			const mp4Ext = Buffer.concat([ftyp, moov64, sidx]);
			assert.deepEqual(parseMp4(mp4Ext), {
				init: [0, ftyp.length + moov64.length - 1],
				index: [ftyp.length + moov64.length, mp4Ext.length - 1],
			});

			assert.throws(() => parseMp4(Buffer.concat([ftyp, sidx])), /MP4 moov\/sidx not found/);
		});

		it('builds valid DASH MPD XML output', () => {
			const xml = buildManifest([
				{
					format: { format_id: '137', codecs: 'avc1.640028', tbr: 2500, width: 1920, height: 1080, fps: 30, container: 'mp4' },
					ranges: { init: [0, 700], index: [701, 900] },
					baseUrl: 'vid1/137',
				},
				{
					format: { format_id: '140', codecs: 'mp4a.40.2', tbr: 128, asr: 44100, container: 'mp4' },
					ranges: { init: [0, 500], index: [501, 650] },
					baseUrl: 'vid1/140',
				},
			], 125);

			assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
			assert.ok(xml.includes('mediaPresentationDuration="PT125S"'));
			assert.ok(xml.includes('contentType="video" mimeType="video/mp4"'));
			assert.ok(xml.includes('contentType="audio" mimeType="audio/mp4"'));
			assert.ok(xml.includes('<BaseURL>vid1/137</BaseURL>'));
			assert.ok(xml.includes('indexRange="701-900"'));
			assert.ok(xml.includes('<Initialization range="0-700"/>'));
		});
	});

	describe('DownloadManager', () => {
		const cacheDir = process.env.AOTV_CACHE_DIR;
		const write = names => names.forEach(name => fs.writeFileSync(path.join(cacheDir, name), 'x'));
		const temporary = id => [`${id}.f137.mp4.part`, `${id}.f140.m4a`, `${id}.temp.mp4`, `${id}.mp4.ytdl`, `${id}.f137.mp4.part-Frag3.part`];

		beforeEach(() => {
			for (const name of fs.readdirSync(cacheDir)) fs.rmSync(path.join(cacheDir, name), { recursive: true });
			DownloadManager.activeDownloads.clear();
		});

		it('keeps running downloads and needed videos, and deletes all other leftovers', () => {
			// The same first characters must not make two ids the same
			const [running, needed, old] = ['-_run_-ning', 'needed-_-id', 'needed-_-ix'];
			const kept = [...temporary(running), `${running}.mp4`, `${needed}.mp4`, `${needed}.webm`, '.gitkeep'];
			write([...kept, ...temporary(needed), ...temporary(old), `${old}.mp4`, 'stray.txt']);
			DownloadManager.activeDownloads.add(running);

			DownloadManager.cleanStaleCache([needed]);

			assert.deepEqual(fs.readdirSync(cacheDir).sort(), kept.sort());
		});

		it('goes on after a file that cannot be deleted', t => {
			write(['aaaaaaaaaaa.mp4', 'bbbbbbbbbbb.mp4', 'ccccccccccc.mp4']);
			t.mock.method(fs, 'unlinkSync', () => { throw new Error('EBUSY'); }, { times: 1 });

			DownloadManager.cleanStaleCache([]);

			assert.equal(fs.readdirSync(cacheDir).length, 1);
		});
	});

	describe('a yt-dlp process that hangs', { skip: process.platform === 'win32' && 'Windows cannot run a shell script as yt-dlp' }, () => {
		const { PATH } = process.env;

		before(() => {
			const binDir = path.join(tmpDir, 'bin');
			fs.mkdirSync(binDir);
			fs.writeFileSync(path.join(binDir, 'yt-dlp'), '#!/bin/sh\nexec sleep 5\n', { mode: 0o755 });
			process.env.PATH = `${binDir}${path.delimiter}${PATH}`;
		});

		after(() => { process.env.PATH = PATH; });

		it('ends the lookup and the download', async t => {
			const parser = new YTDlpParser();
			assert.ok(parser.lookupTimeout >= 60_000);
			parser.lookupTimeout = 100;
			t.mock.property(DownloadManager, 'downloadTimeout', 100);

			const start = Date.now();
			assert.deepEqual(await parser.getVideoAndAudioStreams('dQw4w9WgXcQ'), { error: 'YTDLP_EXECUTION_FAILED' });
			await DownloadManager.downloadVideo('dQw4w9WgXcQ');

			assert.ok(Date.now() - start < 4000);
			assert.equal(DownloadManager.activeDownloads.size, 0);
			PlaybackHealth.reset();
		});
	});

	describe('stream lookups', () => {
		const id = 'dQw4w9WgXcQ';
		let lookups;

		beforeEach(() => {
			for (const cache of [YTDL.stream_cache, YTDL.recent_refreshes]) cache?.entries.clear();
			lookups = 0;
		});

		const answerWith = (t, answer) => t.mock.method(YTDL.parser, 'getVideoAndAudioStreams', async () => {
			lookups++;
			await new Promise(resolve => { setImmediate(resolve); });
			return answer();
		});
		const url = async force => (await YTDL.getStreamFormat(id, '137', force)).url;

		it('refreshes expired stream URLs once for all requests that need it', async t => {
			answerWith(t, () => ({ videoFormats: [{ format_id: '137', url: `url-${lookups}` }], audioFormats: [], duration: 1 }));

			assert.equal(await url(false), 'url-1');
			assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => url(true))), Array(4).fill('url-2'));
			// Opened with the old URL, but answered with a 403 only now
			assert.equal(await url(true), 'url-2');

			YTDL.recent_refreshes.entries.clear();
			assert.equal(await url(true), 'url-3');
		});

		it('hands out new stream URLs as soon as YouTube accepts them, at the announced time at the latest', async t => {
			let refusals;
			let requests = 0;
			const server = http.createServer((_req, res) => {
				requests++;
				res.writeHead(refusals-- > 0 ? 403 : 206).end('x');
			});
			await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
			t.after(() => {
				server.closeAllConnections();
				server.close();
			});
			let availableAt;
			answerWith(t, () => ({
				videoFormats: [{ format_id: '137', url: 'http://127.0.0.1:9/' }],
				audioFormats: [{ format_id: '140', url: `http://127.0.0.1:${server.address().port}/`, available_at: availableAt }],
				duration: 1,
			}));

			refusals = 2;
			availableAt = Math.floor(Date.now() / 1000) + 20;
			const start = Date.now();
			await Promise.all([url(false), url(false)]);
			assert.equal(requests, 3);
			assert.equal(lookups, 1);
			assert.ok(Date.now() - start < 5000);

			YTDL.stream_cache.entries.clear();
			refusals = Infinity;
			availableAt = Math.floor(Date.now() / 1000) + 2;
			await url(false);
			assert.ok(Date.now() >= availableAt * 1000);
		});

		it('renews the expired streams of a prepared video whose manifest is still there', async t => {
			answerWith(t, () => ({ videoFormats: [], audioFormats: [], duration: 1 }));
			YTDL.manifest_cache.set(`${id}:1080`, '<MPD/>');
			t.after(() => YTDL.manifest_cache.entries.clear());
			await YTDL.warmVideo(id, 1080);
			assert.equal(lookups, 1);
			await YTDL.warmVideo(id, 1080);
			assert.equal(lookups, 1);
		});

		it('looks again after a failed refresh', async t => {
			answerWith(t, () => ({ error: 'BROKEN' }));
			const results = await Promise.allSettled([url(true), url(true)]);
			assert.deepEqual(results.map(result => result.reason?.message), ['BROKEN', 'BROKEN']);
			assert.equal(lookups, 1);
			await assert.rejects(url(true), /BROKEN/);
			assert.equal(lookups, 2);
		});

		it('gives YouTube lookups, manifest probes and cached segments a timeout', async t => {
			const signals = [];
			t.mock.method(globalThis, 'fetch', async (_url, init) => { signals.push(init?.signal); });
			t.mock.method(Innertube, 'create', async options => {
				await (options.fetch ?? fetch)('https://www.youtube.com/');
				return { getBasicInfo: async () => ({ basic_info: { id, title: 'x' } }) };
			});
			await YTDL.getVideoInfo(id);
			assert.ok(signals[0] instanceof AbortSignal);

			const { mock } = t.mock.method(globalThis, 'setTimeout');
			const server = http.createServer((_req, res) => { res.end('x'); });
			await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
			t.after(() => {
				server.closeAllConnections();
				server.close();
				SegmentCache.entries.clear();
			});
			const format = { format_id: '137', url: `http://127.0.0.1:${server.address().port}/`, container: 'mp4' };
			await assert.rejects(probeRanges(format), /sidx/);
			await SegmentCache.warm(id, format);
			const delays = mock.calls.map(call => call.arguments[1]);
			assert.ok(delays.includes(30_000) && delays.includes(60_000));
		});
	});

	describe('getVideoInfo', () => {
		it('finds the date and the channel, and prefers the start of a livestream', async t => {
			const videos = {
				upload: { title: 'x', publish_date: '2009-10-24T23:57:33-07:00', start_timestamp: null, channel: { name: 'Rick Astley' } },
				stream: { title: 'x', publish_date: '2018-12-29T10:00:00-08:00', start_timestamp: new Date('2018-12-28T18:41:41Z'), channel: null, author: 'NASA' },
				bare: { title: 'x' },
			};
			// Other cookies make it create a new client
			writeCookies('.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tdates');
			t.after(deleteCookies);
			t.mock.method(Innertube, 'create', async () => ({ getBasicInfo: async id => ({ basic_info: { id, ...videos[id] } }) }));
			const details = async id => {
				const { publishedAt, channel } = (await YTDL.getVideoInfo(id, true)).videoDetails;
				return [publishedAt, channel];
			};
			assert.deepEqual(await details('upload'), ['2009-10-25T06:57:33.000Z', 'Rick Astley']);
			assert.deepEqual(await details('stream'), ['2018-12-28T18:41:41.000Z', 'NASA']);
			assert.deepEqual(await details('bare'), [null, null]);
		});
	});

	describe('SegmentCache', () => {
		let server;
		let baseUrl;

		beforeEach(() => {
			SegmentCache.entries.clear();
			SegmentCache.pending.clear();
		});

		after(() => {
			if (server) {
				server.closeAllConnections?.();
				server.close();
			}
		});

		it('serves valid 206 byte ranges and returns null for invalid/missing/out-of-range', () => {
			const payload = Buffer.from('0123456789abcdef');
			SegmentCache.entries.set('vidA/137', {
				body: payload,
				total: '100',
				contentType: 'video/mp4',
			});

			const hit = SegmentCache.get('vidA', '137', 'bytes=0-3');
			assert.equal(hit.body.toString(), '0123');
			assert.deepEqual(hit.headers, {
				'content-type': 'video/mp4',
				'content-length': '4',
				'content-range': 'bytes 0-3/100',
				'accept-ranges': 'bytes',
			});

			assert.equal(SegmentCache.get('vidA', '137', 'bytes=10-20'), null);
			assert.equal(SegmentCache.get('vidA', '137', 'bytes=5-2'), null);
			assert.equal(SegmentCache.get('vidA', '137', 'bytes=abc'), null);
			assert.equal(SegmentCache.get('vidA', '999', 'bytes=0-3'), null);
		});

		it('deduplicates concurrent warm() calls for the same format', async () => {
			let calls = 0;
			let release;
			const originalDownload = SegmentCache.download;
			SegmentCache.download = async key => {
				calls++;
				await new Promise(resolve => { release = resolve; });
				SegmentCache.entries.set(key, { body: Buffer.from('ok'), total: '2', contentType: 'video/mp4' });
			};

			try {
				const p1 = SegmentCache.warm('vidDedup', { format_id: '137' });
				const p2 = SegmentCache.warm('vidDedup', { format_id: '137' });
				assert.equal(calls, 1);
				release();
				await Promise.all([p1, p2]);
				assert.equal(calls, 1);
				assert.ok(SegmentCache.entries.has('vidDedup/137'));
			} finally {
				SegmentCache.download = originalDownload;
			}
		});

		it('evicts oldest entries past MAX_ENTRIES (6)', async () => {
			const body = Buffer.alloc(16, 0x41);
			server = http.createServer((_req, res) => {
				res.writeHead(206, {
					'content-type': 'video/mp4',
					'content-range': 'bytes 0-15/100',
				});
				res.end(body);
			});
			await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); });
			const { port } = server.address();
			baseUrl = `http://127.0.0.1:${port}`;

			for (let i = 1; i <= 7; i++) {
				await SegmentCache.warm(`vid${i}`, {
					format_id: '137',
					url: `${baseUrl}/segment/${i}`,
					tbr: 100,
					filesize: 16,
					http_headers: {},
				});
			}

			assert.equal(SegmentCache.entries.size, 6);
			assert.equal(SegmentCache.entries.has('vid1/137'), false);
			for (let i = 2; i <= 7; i++) {
				assert.equal(SegmentCache.entries.has(`vid${i}/137`), true);
			}
		});
	});
});
