import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

import { interceptHttps } from '../helpers/https.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-twitch-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { TwitchConfig } = await import('../../src/utils/Config.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');

const BROADCASTER = { id: '1', login: 'streamer' };

describe('Twitch', () => {
	let twitch;
	let users;
	let tokens;
	let revoked;

	before(async () => {
		twitch = await interceptHttps(({ host, path: url, headers }) => {
			if (host === 'id.twitch.tv') {
				tokens++;
				return { json: { access_token: `access-${tokens}`, refresh_token: `refresh-${tokens}`, expires_in: 3600 } };
			}
			if (headers.authorization === `Bearer ${revoked}`) return { status: 401, json: {} };
			if (url.startsWith('/helix/users')) return users;
			return { json: {} };
		});
	});

	beforeEach(() => {
		twitch.requests.length = 0;
		tokens = 0;
		revoked = undefined;
		users = { json: { data: [BROADCASTER] } };
		TwitchConfig.isEnabled = true;
		TwitchConfig.clientID = 'client';
		TwitchConfig.clientSecret = 'secret';
		TwitchConfig.accessToken = 'old-access';
		TwitchConfig.refreshToken = 'old-refresh';
		TwitchConfig.expiresAt = 0;
		TwitchConfig.appExpiresAt = 0;
		TwitchConfig.data = BROADCASTER;
		TwitchConfig.titleReplacement = 'Live: {{videoTitle}}';
	});

	after(() => {
		twitch.stop();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('keeps the renewed tokens and the stored channel when the user lookup fails', async () => {
		for (const [index, answer] of [{ status: 401, json: {} }, { json: {} }, { json: { data: [] } }].entries()) {
			users = answer;
			TwitchConfig.expiresAt = 0;

			assert.equal(await Twitch.getAccessToken(), `access-${index + 1}`);
			assert.equal(TwitchConfig.accessToken, `access-${index + 1}`);
			assert.equal(TwitchConfig.refreshToken, `refresh-${index + 1}`);
			assert.deepEqual(TwitchConfig.data, BROADCASTER);
			assert.equal(twitch.requests.length, (index + 1) * 2, 'the lookup has to be finished');
		}
	});

	it('still reports a failed lookup when connecting an account', async () => {
		users = { status: 401, json: {} };
		await assert.rejects(Twitch.connectWithCode('code', 'http://localhost'));
	});

	it('renews a token once for parallel requests, and again when it expires later', async () => {
		assert.deepEqual(await Promise.all([1, 2, 3].map(() => Twitch.getAccessToken())), Array(3).fill('access-1'));
		assert.equal(tokens, 1);
		TwitchConfig.expiresAt = 0;
		assert.equal(await Twitch.getAccessToken(), 'access-2');

		assert.deepEqual(await Promise.all([1, 2, 3].map(() => Twitch.getAppAccessToken())), Array(3).fill('access-3'));
		TwitchConfig.appExpiresAt = 0;
		assert.equal(await Twitch.getAppAccessToken(), 'access-4');
	});

	it('replaces a token Twitch revoked before its expiry date, and gives up when that does not help', async () => {
		const nextYear = Temporal.Now.instant().add({ hours: 24 * 365 }).toString();
		revoked = 'revoked';

		for (const send of [() => Twitch.searchCategories('x'), () => Twitch.getGamesByTwitchID('5')]) {
			Object.assign(TwitchConfig, { appAccessToken: 'revoked', appExpiresAt: nextYear });
			await send();
			assert.match(TwitchConfig.appAccessToken, /^access-/);
		}

		Object.assign(TwitchConfig, { accessToken: 'revoked', expiresAt: nextYear });
		await Twitch.updateChannelInformation({ title: 'x', game_id: '5' });
		assert.equal(twitch.requests.at(-1).headers.authorization, `Bearer ${TwitchConfig.accessToken}`);

		tokens = 0;
		revoked = 'access-1';
		Object.assign(TwitchConfig, { appAccessToken: 'access-1', appExpiresAt: nextYear });
		await assert.rejects(Twitch.searchCategories('x'), { message: /401/ });
		assert.equal(tokens, 1);
	});

	it('sends titles with replacement patterns unchanged', async () => {
		await Twitch.updateChannelInformation({ title: 'Cash $& $1 $$ $\'', game_id: '5' });
		const { method, body } = twitch.requests.at(-1);
		assert.equal(method, 'PATCH');
		assert.deepEqual(JSON.parse(body), { title: 'Live: Cash $& $1 $$ $\'', game_id: '5' });
	});

	it('gives every request a timeout', async t => {
		const { mock } = t.mock.method(globalThis, 'setTimeout');
		await Twitch.updateChannelInformation({ title: 'x', game_id: '5' });
		await Twitch.searchCategories('x');
		await Twitch.getGamesByTwitchID('5');

		// Two token requests, the user lookup, the title update, the search and the game lookup
		assert.equal(twitch.requests.length, 6);
		// got subtracts the milliseconds that already passed
		assert.equal(mock.calls.filter(({ arguments: [, delay] }) => delay > 14_000 && delay <= 15_000).length, 6);
	});
});
