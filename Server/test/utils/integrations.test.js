import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-integrations-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { consumeState, createState } = await import('../../src/api/auth/OAuthState.js');
const { default: Config, TwitchConfig, YouTubeConfig } = await import('../../src/utils/Config.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');
const {
	compareVersions,
	default: UpdateChecker,
	detectInstallType,
	isNewerVersion,
} = await import('../../src/utils/UpdateChecker.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');

describe('Integrations and UpdateChecker', () => {
	after(async () => {
		await Config.closeWatcher();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('UpdateChecker', () => {
		it('compares version strings including legacy v.2.0 and prerelease suffixes', () => {
			assert.equal(compareVersions('v.2.0', '2.0.0'), 0);
			assert.equal(compareVersions('v2.1.0', 'v2.0.9'), 1);
			assert.equal(compareVersions('2.1.0-beta.1', '2.1.0'), 0);
			assert.equal(compareVersions('v2.10.0', 'v2.2.0'), 1);
			assert.equal(compareVersions('1.9.9', '2.0.0'), -1);

			assert.equal(isNewerVersion('v2.4.0', '2.3.1'), true);
			assert.equal(isNewerVersion('v2.3.1', '2.3.1'), false);
		});

		it('detects source vs release install types from directory markers', () => {
			const srcClient = path.join(tmpDir, 'src-client');
			fs.mkdirSync(path.join(srcClient, 'Client'), { recursive: true });
			fs.mkdirSync(path.join(srcClient, 'Server'), { recursive: true });
			fs.writeFileSync(path.join(srcClient, 'Client', 'package.json'), '{}');
			assert.equal(detectInstallType(path.join(srcClient, 'Server')), 'source');

			const srcGit = path.join(tmpDir, 'src-git');
			fs.mkdirSync(path.join(srcGit, '.git'), { recursive: true });
			fs.mkdirSync(path.join(srcGit, 'Server'), { recursive: true });
			assert.equal(detectInstallType(path.join(srcGit, 'Server')), 'source');

			const rel = path.join(tmpDir, 'release-install');
			fs.mkdirSync(path.join(rel, 'Server'), { recursive: true });
			assert.equal(detectInstallType(path.join(rel, 'Server')), 'release');
		});

		it('evaluates all auto-update eligibility branches', () => {
			const saved = {
				installType: UpdateChecker.installType,
				latestRelease: UpdateChecker.latestRelease,
				currentVersion: UpdateChecker.currentVersion,
			};

			try {
				UpdateChecker.currentVersion = '2.3.1';
				UpdateChecker.installType = 'source';
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /source/i);

				UpdateChecker.installType = 'release';
				UpdateChecker.latestRelease = null;
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /latest/i);

				UpdateChecker.latestRelease = { version: 'v2.4.0', download_url: null };
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /zip/i);

				UpdateChecker.latestRelease = {
					version: 'v2.4.0',
					download_url: 'https://example.com/r.zip',
					min_node_version: '999.0.0',
				};
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /Node\.js/i);

				UpdateChecker.latestRelease = {
					version: 'v2.4.0',
					download_url: 'https://example.com/r.zip',
					min_auto_update_version: '2.3.5',
				};
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /Direct auto-update/i);

				UpdateChecker.latestRelease = {
					version: 'v2.4.0',
					download_url: 'https://example.com/r.zip',
					min_node_version: '20.0.0',
					min_auto_update_version: '2.3.0',
				};
				assert.deepEqual(UpdateChecker.getAutoUpdateEligibility(), { can_auto_update: true, reason: null });
			} finally {
				UpdateChecker.installType = saved.installType;
				UpdateChecker.latestRelease = saved.latestRelease;
				UpdateChecker.currentVersion = saved.currentVersion;
			}
		});
	});

	describe('OAuthState', () => {
		it('creates single-use state tokens and rejects cross-service or expired states', () => {
			const state = createState('twitch');
			assert.equal(consumeState(state, 'youtube'), false);
			// Cross-service attempt also consumes the token
			assert.equal(consumeState(state, 'twitch'), false);

			const validState = createState('youtube');
			assert.equal(consumeState(validState, 'youtube'), true);
			assert.equal(consumeState(validState, 'youtube'), false);

			const realNow = Date.now;
			try {
				Date.now = () => 1_000_000;
				const expiring = createState('twitch');
				Date.now = () => 1_000_000 + 10 * 60 * 1000 + 1;
				assert.equal(consumeState(expiring, 'twitch'), false);
			} finally {
				Date.now = realNow;
			}
		});
	});

	describe('YouTube.buildTitle', () => {
		it('replaces template placeholder, strips angle brackets, and truncates to 100 chars', () => {
			const original = YouTubeConfig.titleReplacement;
			try {
				YouTubeConfig.titleReplacement = '[Live] {{videoTitle}}';
				assert.equal(YouTube.buildTitle('A <Cool> Video'), '[Live] A Cool Video');

				const longTitle = 'X'.repeat(150);
				const built = YouTube.buildTitle(longTitle);
				assert.equal(built.length, 100);
				assert.ok(built.startsWith('[Live] XXX'));
			} finally {
				YouTubeConfig.titleReplacement = original;
			}
		});
	});

	describe('Twitch Temporal.Instant token validity', () => {
		it('handles valid future ISO (UTC & offset), expired ISO, 0, and unparseable values without network calls', async () => {
			const originalRequestToken = Twitch.requestToken;
			const originalGetTwitchInfo = Twitch.getTwitchInfo;

			let tokenCalls = 0;
			Twitch.requestToken = async params => {
				tokenCalls++;
				return {
					access_token: `renewed-${params.grant_type}-${tokenCalls}`,
					refresh_token: 'renewed-refresh',
					expires_in: 3600,
				};
			};
			Twitch.getTwitchInfo = async () => ({ id: '12345' });

			try {
				TwitchConfig.clientID = 'test-client-id';
				TwitchConfig.clientSecret = 'test-client-secret';
				TwitchConfig.refreshToken = 'test-refresh';

				// Valid future UTC instant -> cached token reused
				const futureUtc = Temporal.Now.instant().add({ hours: 1 }).toString();
				TwitchConfig.accessToken = 'valid-utc-token';
				TwitchConfig.expiresAt = futureUtc;
				assert.equal(await Twitch.getAccessToken(), 'valid-utc-token');
				assert.equal(tokenCalls, 0);

				// Valid future ISO string with offset -> cached token reused
				const futureOffset = Temporal.Now.zonedDateTimeISO('Europe/Berlin').add({ hours: 1 }).toString({ timeZoneName: 'never' });
				TwitchConfig.accessToken = 'valid-offset-token';
				TwitchConfig.expiresAt = futureOffset;
				assert.equal(await Twitch.getAccessToken(), 'valid-offset-token');
				assert.equal(tokenCalls, 0);

				// Expired ISO -> renews
				TwitchConfig.expiresAt = Temporal.Now.instant().subtract({ minutes: 5 }).toString();
				assert.equal(await Twitch.getAccessToken(), 'renewed-refresh_token-1');
				assert.equal(tokenCalls, 1);

				// Numeric 0 -> renews
				TwitchConfig.expiresAt = 0;
				assert.equal(await Twitch.getAccessToken(), 'renewed-refresh_token-2');
				assert.equal(tokenCalls, 2);

				// Unparseable string -> renews
				TwitchConfig.expiresAt = 'not-a-timestamp';
				assert.equal(await Twitch.getAccessToken(), 'renewed-refresh_token-3');
				assert.equal(tokenCalls, 3);

				// App access token validity checks
				TwitchConfig.appAccessToken = 'valid-app-token';
				TwitchConfig.appExpiresAt = futureUtc;
				assert.equal(await Twitch.getAppAccessToken(), 'valid-app-token');
				assert.equal(tokenCalls, 3);

				TwitchConfig.appExpiresAt = 0;
				assert.equal(await Twitch.getAppAccessToken(), 'renewed-client_credentials-4');
				assert.equal(tokenCalls, 4);

				TwitchConfig.appExpiresAt = 'invalid-date';
				assert.equal(await Twitch.getAppAccessToken(), 'renewed-client_credentials-5');
				assert.equal(tokenCalls, 5);
			} finally {
				Twitch.requestToken = originalRequestToken;
				Twitch.getTwitchInfo = originalGetTwitchInfo;
			}
		});
	});
});
