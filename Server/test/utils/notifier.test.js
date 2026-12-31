import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

import { interceptHttps } from '../helpers/https.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-notifier-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');

const { default: Config } = await import('../../src/utils/Config.js');
const { default: Notifier, WEBHOOK_PATTERN } = await import('../../src/utils/Notifier.js');
const { default: UpdateChecker } = await import('../../src/utils/UpdateChecker.js');
const { default: PlaybackHealth } = await import('../../src/utils/ytdl/PlaybackHealth.js');

const URL = 'https://discord.com/api/webhooks/123/secret-Token_1';

describe('Notifier', () => {
	let discord;
	let answers;
	const messages = async () => {
		await Notifier.queue;
		return discord.requests.map(({ body }) => JSON.stringify(JSON.parse(body).embeds));
	};

	before(async () => {
		discord = await interceptHttps(() => ({ status: answers.shift() ?? 204, json: {} }));
	});

	beforeEach(() => {
		answers = [];
		discord.requests.length = 0;
		Notifier.lastSent.clear();
		PlaybackHealth.reset();
		UpdateChecker.latestRelease = null;
		Config.update('obs', { auto_start_enabled: false, auto_resolve_enabled: false });
		Config.update('notifications', { discord_enabled: true, discord_webhook_url: URL, fallback: true, stream: true, youtube: true, update: true, ping_enabled: false, ping_type: 'user', ping_id: '', ping_fallback: false, ping_stream: false, last_version: '' });
	});

	after(() => {
		discord.stop();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('accepts only Discord webhooks', () => {
		for (const url of [URL, 'https://ptb.discord.com/api/webhooks/1/a', 'https://discordapp.com/api/v10/webhooks/1/a']) assert.match(url, WEBHOOK_PATTERN);
		for (const url of ['http://discord.com/api/webhooks/1/a', 'https://discord.com@evil.com/api/webhooks/1/a', `${URL}/../../x`, `${URL}?a=b`, `x${URL}`]) assert.doesNotMatch(url, WEBHOOK_PATTERN);
	});

	it('sends what happened to the scene, in order and without pinging anyone', async () => {
		Notifier.sceneLeft('@everyone');
		Notifier.sceneRestored('@everyone');
		const [left, restored] = await messages();
		assert.match(left, /@everyone.*Resolved/);
		assert.match(restored, /play again/);
		assert.equal(discord.requests[0].path, '/api/webhooks/123/secret-Token_1');
		assert.deepEqual(JSON.parse(discord.requests[0].body).allowed_mentions, { parse: [] });
	});

	it('pings the chosen user or role about the chosen messages, but not about good news', async () => {
		const id = '123456789012345678';
		const sent = async (settings, send) => {
			Config.update('notifications', { ping_enabled: true, ping_type: 'user', ping_id: id, ping_fallback: true, ...settings });
			discord.requests.length = 0;
			send();
			await Notifier.queue;
			const { content, allowed_mentions } = JSON.parse(discord.requests[0].body);
			return [content, allowed_mentions];
		};
		const silent = [undefined, { parse: [] }];
		const problem = () => Notifier.sceneLeft('@everyone');

		assert.deepEqual(await sent({}, problem), [`<@${id}>`, { parse: [], users: [id] }]);
		assert.deepEqual(await sent({ ping_type: 'role' }, problem), [`<@&${id}>`, { parse: [], roles: [id] }]);
		assert.deepEqual(await sent({}, () => Notifier.sceneRestored('TV')), silent);
		assert.deepEqual(await sent({}, () => Notifier.streamChanged('ended')), silent);
		assert.deepEqual(await sent({ ping_fallback: false }, problem), silent);
		assert.deepEqual(await sent({ ping_enabled: false }, problem), silent);
	});

	it('sends nothing that is turned off', async () => {
		for (const off of [{ stream: false }, { stream: true, discord_enabled: false }, { discord_enabled: true, discord_webhook_url: '' }]) {
			Config.update('notifications', off);
			Notifier.streamChanged('ended');
		}
		assert.deepEqual(await messages(), []);
	});

	it('reports a stream once, however many players noticed', async () => {
		for (const event of ['ended', 'ended', 'back', 'back']) Notifier.streamChanged(event);
		assert.equal((await messages()).length, 2);
	});

	it('reports a YouTube problem once in a while and a release only once', async () => {
		PlaybackHealth.recordBotCheck(false);
		UpdateChecker.latestRelease = { version: 'v99.0.0', url: 'https://example.com/release' };
		Notifier.check();
		PlaybackHealth.recordSuccess();
		PlaybackHealth.recordBotCheck(false);
		Notifier.check();
		// Also after a restart
		Notifier.lastSent.clear();
		PlaybackHealth.reset();
		Notifier.check();
		const sent = await messages();
		assert.equal(sent.length, 2);
		assert.match(sent[0], /bot check/);
		assert.match(sent[1], /v99\.0\.0.*https:\/\/example\.com\/release/);
	});

	it('tries again when Discord is unreachable, but not when the webhook is gone', async () => {
		Notifier.retryDelay = 10;
		answers = [500, 429, 204];
		Notifier.streamChanged('ended');
		const sent = await messages();
		assert.equal(sent.length, 3);
		assert.deepEqual(sent.map(message => message.includes('Happened <t:')), [false, true, true]);

		answers = [404];
		Notifier.streamChanged('failed');
		assert.equal((await messages()).length, 4);
	});

	it('never shows the webhook in an error', async () => {
		answers = [404];
		await assert.rejects(Notifier.post(URL, { title: 'x' }), error => {
			assert.equal(error.cause, undefined);
			assert.equal(error.message.includes('secret'), false);
			return /does not exist/.test(error.message);
		});
	});
});
