import assert from 'node:assert/strict';
import { Blob, Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { PASSWORD, startApp } from '../helpers/app.js';

const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');
const { PATHS } = await import('../../src/utils/Paths.js');

const JSON_HEADERS = { 'authorization': PASSWORD, 'content-type': 'application/json' };

describe('HTTP layer', () => {
	let app;

	before(async () => {
		app = await startApp();
		await VideoDatabase.createVideo({
			id: 'thumbVideo1',
			title: 'Thumb',
			gameId: '499973',
			thumbnail_url: '',
			length: 10,
			source_type: 'youtube',
			file_path: '',
		});
	});

	after(() => app.stop());

	const upload = (id, name, content, headers = { authorization: PASSWORD }) => {
		const form = new FormData();
		if (name) form.append('thumbnail', new Blob([content]), name);
		else form.append('other', 'value');
		return fetch(`${app.baseUrl}/api/videos/id/${id}/thumbnail`, { method: 'POST', headers, body: form });
	};

	describe('request bodies', () => {
		const post = (body, headers = JSON_HEADERS) => fetch(`${app.baseUrl}/api/games/name`, { method: 'POST', headers, body });

		it('parses JSON, with and without a charset', async () => {
			assert.equal((await post('{"title":"Just"}')).status, 200);
			assert.equal((await post('{"title":"Pokémon"}', { ...JSON_HEADERS, 'content-type': 'application/json; charset=utf-8' })).status, 200);
		});

		it('parses URL-encoded forms, which is what curl -d sends', async () => {
			assert.equal((await post('title=Always+On', { 'authorization': PASSWORD, 'content-type': 'application/x-www-form-urlencoded' })).status, 200);
		});

		it('answers malformed JSON and non-object JSON with 400', async () => {
			for (const body of ['{"title":', '"text"']) {
				const res = await post(body);
				assert.equal(res.status, 400);
				assert.equal((await res.json()).status, 'error');
			}
		});

		it('treats a missing or empty body as an empty object', async () => {
			for (const res of [await post(undefined, { authorization: PASSWORD }), await post('')]) {
				assert.equal(res.status, 400);
				assert.match((await res.json()).message, /"title" is required/);
			}
		});

		it('accepts JSON up to 3 MB and rejects more with 413', async () => {
			assert.equal((await post(JSON.stringify({ title: 'x', pad: 'a'.repeat(2.9 * 1024 * 1024) }))).status, 200);
			assert.equal((await post(JSON.stringify({ title: 'a'.repeat(3.1 * 1024 * 1024) }))).status, 413);
		});

		it('keeps multi-byte characters intact across chunks', async () => {
			const title = 'ü€😀'.repeat(60_000);
			const res = await fetch(`${app.baseUrl}/api/videos/id/thumbVideo1`, {
				method: 'POST',
				headers: JSON_HEADERS,
				body: JSON.stringify({ title }),
			});
			assert.equal((await res.json()).data.title, title);
		});
	});

	describe('thumbnail upload', () => {
		it('stores the exact bytes, serves them, and removes them with the video', async () => {
			const bytes = Buffer.from(Array.from({ length: 200_000 }, (_, i) => (i * 7) % 256));
			const res = await upload('thumbVideo1', 'My Picture.PNG', bytes);
			assert.equal(res.status, 200);
			assert.equal((await res.json()).data.thumbnail_url, '/thumbnails/thumbVideo1.png');

			const served = await fetch(`${app.baseUrl}/thumbnails/thumbVideo1.png`);
			assert.equal(served.status, 200);
			assert.equal(served.headers.get('content-type'), 'image/png');
			assert.deepEqual(Buffer.from(await served.arrayBuffer()), bytes);

			const { code } = await app.api('POST', '/api/videos/id/thumbVideo1/delete', { force: true });
			assert.equal(code, 200);
			assert.equal((await fetch(`${app.baseUrl}/api/videos/id/thumbVideo1`, { headers: JSON_HEADERS })).status, 400);
			for (let i = 0; i < 50 && fs.existsSync(path.join(PATHS.thumbnailsDir, 'thumbVideo1.png')); i++) {
				await new Promise(resolve => { globalThis.setTimeout(resolve, 10); });
			}
			assert.equal(fs.existsSync(path.join(PATHS.thumbnailsDir, 'thumbVideo1.png')), false);
		});

		it('rejects a missing password, unknown videos, missing files and other file types', async () => {
			await VideoDatabase.createVideo({ id: 'thumbVideo2', title: 'T', gameId: '499973', thumbnail_url: '', length: 1, source_type: 'youtube', file_path: '' });

			assert.equal((await upload('thumbVideo2', 'a.png', 'x', {})).status, 401);
			assert.match((await (await upload('nope', 'a.png', 'x')).json()).message, /Couldn't find video/);
			assert.match((await (await upload('thumbVideo2', null)).json()).message, /No thumbnail file uploaded/);
			assert.match((await app.api('POST', '/api/videos/id/thumbVideo2/thumbnail', {})).message, /No thumbnail file uploaded/);
			assert.match((await (await upload('thumbVideo2', 'a.svg', 'x')).json()).message, /Invalid file type/);
		});
	});

	describe('responses', () => {
		it('answers JSON in the status/data envelope', async () => {
			const res = await fetch(`${app.baseUrl}/api/games`, { headers: JSON_HEADERS });
			assert.match(res.headers.get('content-type'), /^application\/json/);
			const body = await res.json();
			assert.equal(body.status, 'success');
			assert.ok(Array.isArray(body.data));
		});

		it('allows cross-origin requests and answers preflights', async () => {
			const res = await fetch(`${app.baseUrl}/api/games`, { headers: { ...JSON_HEADERS, origin: 'http://localhost:8087' } });
			assert.equal(res.headers.get('access-control-allow-origin'), '*');

			const preflight = await fetch(`${app.baseUrl}/api/games`, {
				method: 'OPTIONS',
				headers: {
					'origin': 'http://localhost:8087',
					'access-control-request-method': 'PUT',
					'access-control-request-headers': 'authorization,content-type',
				},
			});
			assert.equal(preflight.status, 204);
			assert.match(preflight.headers.get('access-control-allow-methods'), /PUT/);
			assert.equal(preflight.headers.get('access-control-allow-headers'), 'authorization,content-type');
		});

		it('revalidates unchanged files with an ETag', async () => {
			fs.writeFileSync(path.join(PATHS.thumbnailsDir, 'etag.png'), 'png');
			const first = await fetch(`${app.baseUrl}/thumbnails/etag.png`);
			const etag = first.headers.get('etag');
			assert.ok(etag);
			// Without cache-control, fetch adds "no-cache", which asks for a full response
			const second = await fetch(`${app.baseUrl}/thumbnails/etag.png`, { headers: { 'if-none-match': etag, 'cache-control': 'max-age=0' } });
			assert.equal(second.status, 304);
		});

		it('returns 404 for unknown files and API routes, and never leaves the thumbnail folder', async () => {
			assert.equal((await fetch(`${app.baseUrl}/thumbnails/missing.png`)).status, 404);
			assert.equal((await fetch(`${app.baseUrl}/api/does-not-exist`)).status, 404);
			const res = await fetch(`${app.baseUrl}/thumbnails/..%2fconfig.json`);
			assert.ok(res.status >= 400, `got ${res.status}`);
		});
	});
});
