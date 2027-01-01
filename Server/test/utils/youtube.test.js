import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

import { interceptHttps } from '../helpers/https.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-youtube-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { YouTubeConfig } = await import('../../src/utils/Config.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');

describe('YouTube', () => {
	let google;
	let tokens;

	before(async () => {
		google = await interceptHttps(({ method, host, path: url }) => {
			if (host === 'oauth2.googleapis.com') return { json: { access_token: `access-${++tokens}`, expires_in: 3600 } };
			if (url.includes('/liveBroadcasts')) return { json: { items: [{ id: 'live' }] } };
			if (method === 'GET') return { json: { items: [{ snippet: { title: 'old', categoryId: '20' } }] } };
			return { json: {} };
		});
	});

	beforeEach(() => {
		google.requests.length = 0;
		tokens = 0;
		YouTube.lastTitle = null;
		YouTubeConfig.isEnabled = true;
		YouTubeConfig.refreshToken = 'refresh';
		YouTubeConfig.expiresAt = 0;
		YouTubeConfig.titleReplacement = 'Live: {{videoTitle}}';
	});

	after(() => {
		google.stop();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('renews the token once for parallel requests, and again when it expires later', async () => {
		assert.deepEqual(await Promise.all([1, 2, 3].map(() => YouTube.getAccessToken())), Array(3).fill('access-1'));
		assert.equal(tokens, 1);
		YouTubeConfig.expiresAt = 0;
		assert.equal(await YouTube.getAccessToken(), 'access-2');
	});

	it('sends titles with replacement patterns unchanged', async () => {
		await YouTube.updateTitle('Cash $& $1 $$');
		assert.equal(JSON.parse(google.requests.at(-1).body).snippet.title, 'Live: Cash $& $1 $$');
	});

	it('gives every request a timeout', async t => {
		const { mock } = t.mock.method(globalThis, 'setTimeout');
		await YouTube.updateTitle('x');

		// Token, broadcasts, snippet and the update itself
		assert.equal(google.requests.length, 4);
		// got subtracts the milliseconds that already passed
		assert.equal(mock.calls.filter(({ arguments: [, delay] }) => delay > 14_000 && delay <= 15_000).length, 4);
	});
});
