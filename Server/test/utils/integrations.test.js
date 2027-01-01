import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from 'node:util';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-integrations-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

// Plays GitHub and every other remote host; the URL has to be known before UpdateChecker is imported
const SERVER_DIR = fileURLToPath(new URL('../..', import.meta.url));
let handleRequest;
const remote = http.createServer((req, res) => handleRequest(req, res)).listen(0, '127.0.0.1');
await new Promise(resolve => { remote.once('listening', resolve); });
const remoteUrl = `http://127.0.0.1:${remote.address().port}`;
process.env.AOTV_UPDATE_URL = `${remoteUrl}/latest`;

const { consumeState, createState } = await import('../../src/api/auth/OAuthState.js');
const { default: Config, TwitchConfig, YouTubeConfig } = await import('../../src/utils/Config.js');
const { default: Twitch } = await import('../../src/utils/Twitch.js');
const {
	compareVersions,
	default: UpdateChecker,
	detectInstallType,
	isNewerVersion,
} = await import('../../src/utils/UpdateChecker.js');
const { default: Utils } = await import('../../src/utils/index.js');
const { default: YouTube } = await import('../../src/utils/YouTube.js');

describe('Integrations and UpdateChecker', () => {
	after(() => {
		remote.close();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('UpdateChecker', () => {
		it('compares version strings including legacy v.2.0 and prerelease suffixes', () => {
			assert.equal(compareVersions('v.2.0', '2.0.0'), 0);
			assert.equal(compareVersions('v2.1.0', 'v2.0.9'), 1);
			for (const [older, newer] of [
				['2.4.1', 'v3.0.0-beta.1'], ['3.0.0-beta.1', 'v3.0.0-beta.2'], ['3.0.0-beta.2', 'v3.0.0-beta.10'],
				['3.0.0-beta.10', 'v3.0.0-rc.1'], ['3.0.0-rc.1', 'v3.0.0'], ['3.0.0', 'v3.0.1-beta.1'],
			]) {
				assert.equal(compareVersions(older, newer), -1, `${older} < ${newer}`);
				assert.equal(compareVersions(newer, older), 1, `${newer} > ${older}`);
			}
			assert.equal(compareVersions('v3.0.0-beta.1', '3.0.0-beta.1'), 0);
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
				assert.equal(UpdateChecker.getAutoUpdateEligibility().can_auto_update, false);
				assert.match(UpdateChecker.getAutoUpdateEligibility().reason, /checksum.*manually/i);

				UpdateChecker.latestRelease.sha256 = 'a'.repeat(64);
				assert.deepEqual(UpdateChecker.getAutoUpdateEligibility(), { can_auto_update: true, reason: null });
			} finally {
				UpdateChecker.installType = saved.installType;
				UpdateChecker.latestRelease = saved.latestRelease;
				UpdateChecker.currentVersion = saved.currentVersion;
			}
		});
	});

	describe('UpdateChecker.check', () => {
		const saved = { latestRelease: UpdateChecker.latestRelease, lastETag: UpdateChecker.lastETag };

		// Answers like GitHub: 304 when the ETag matches. Returns the paths that were requested.
		const serveRelease = (assets, manifest) => {
			const requests = [];
			handleRequest = (req, res) => {
				requests.push(req.url);
				if (req.url === '/latest') {
					if (req.headers['if-none-match'] === '"r1"') return res.writeHead(304).end();
					return res.writeHead(200, { etag: '"r1"' }).end(JSON.stringify({ tag_name: 'v999.0.0', html_url: remoteUrl, assets }));
				}
				const body = manifest();
				res.writeHead(body ? 200 : 500).end(body && JSON.stringify(body));
			};
			UpdateChecker.latestRelease = null;
			UpdateChecker.lastETag = null;
			return requests;
		};
		const zip = { name: 'app.zip', browser_download_url: `${remoteUrl}/app.zip` };

		after(() => Object.assign(UpdateChecker, saved));

		it('reads the manifest again after it failed once, then uses the ETag', async () => {
			assert.equal(Config.updateCheckEnabled, true);
			let manifest = null;
			const requests = serveRelease([zip, { name: 'update-manifest.json', browser_download_url: `${remoteUrl}/manifest` }], () => manifest);

			await UpdateChecker.check();
			assert.equal(UpdateChecker.latestRelease.version, 'v999.0.0');
			assert.equal(UpdateChecker.latestRelease.sha256, null);

			manifest = { asset: 'app.zip', sha256: 'abc', min_node_version: '26.3' };
			await UpdateChecker.check();
			assert.equal(UpdateChecker.latestRelease.sha256, 'abc');
			assert.equal(UpdateChecker.latestRelease.min_node_version, '26.3');

			await UpdateChecker.check();
			assert.deepEqual(requests, ['/latest', '/manifest', '/latest', '/manifest', '/latest']);
			assert.equal(UpdateChecker.latestRelease.sha256, 'abc');
		});

		it('offers pre-releases only while beta versions are turned on', async () => {
			const { currentVersion } = UpdateChecker;
			const requests = [];
			let releases = ['v2.4.2', 'v3.0.0-beta.2', 'v3.0.0-beta.10', 'v2.4.1'];
			handleRequest = (req, res) => {
				requests.push([req.url, req.headers['if-none-match']]);
				const list = releases.map(tag_name => ({ tag_name, html_url: remoteUrl, assets: [zip] }));
				const draft = { tag_name: 'v9.0.0', draft: true, assets: [] };
				res.writeHead(200, { etag: '"e"' }).end(JSON.stringify(req.url === '/latest' ? list.find(r => !r.tag_name.includes('-')) : [draft, ...list]));
			};
			const offered = async beta => {
				Config.updateCheckBeta = beta;
				await UpdateChecker.check();
				return UpdateChecker.updateAvailable && UpdateChecker.latestRelease.version;
			};
			UpdateChecker.latestRelease = null;
			UpdateChecker.lastETag = null;

			try {
				UpdateChecker.currentVersion = '2.4.1';
				assert.equal(await offered(false), 'v2.4.2');
				assert.equal(await offered(true), 'v3.0.0-beta.10');
				// Turned off again: the beta is gone at once, also without an answer from GitHub
				assert.equal(await offered(false), 'v2.4.2');
				// The ETag of one address says nothing about the other
				assert.deepEqual(requests, [['/latest', undefined], ['/?per_page=30', undefined], ['/latest', undefined]]);

				UpdateChecker.currentVersion = '3.0.0-beta.10';
				assert.equal(await offered(true), false);
				assert.equal(await offered(false), false);
				releases = ['v3.0.0', ...releases];
				assert.equal(await offered(true), 'v3.0.0');
				assert.equal(await offered(false), 'v3.0.0');
			} finally {
				Config.updateCheckBeta = false;
				UpdateChecker.currentVersion = currentVersion;
			}
		});

		it('remembers a release without a manifest', async () => {
			serveRelease([zip]);
			await UpdateChecker.check();
			assert.equal(UpdateChecker.lastETag, '"r1"');
		});
	});

	describe('ReleaseUpdater', () => {
		it('refuses an archive without a matching checksum', async () => {
			// ReleaseUpdater works in its own install folder, so it runs from a copy
			const root = path.join(tmpDir, 'updater');
			fs.cpSync(path.join(SERVER_DIR, 'src'), path.join(root, 'src'), { recursive: true });
			fs.copyFileSync(path.join(SERVER_DIR, 'package.json'), path.join(root, 'package.json'));
			fs.symlinkSync(path.join(SERVER_DIR, 'node_modules'), path.join(root, 'node_modules'), 'junction');
			const { default: ReleaseUpdater, findBackup } = await import(pathToFileURL(path.join(root, 'src/utils/ReleaseUpdater.js')).href);

			handleRequest = (req, res) => res.end('not a zip');
			const failure = async sha256 => {
				await ReleaseUpdater.run({ version: 'v999.0.0', download_url: `${remoteUrl}/app.zip`, sha256 });
				return ReleaseUpdater.status.error;
			};

			assert.match(await failure(null), /checksum mismatch/);
			assert.match(await failure('a'.repeat(64)), /checksum mismatch/);
			assert.match(await failure(crypto.hash('sha256', 'not a zip').toUpperCase()), /^Extracting release failed/);
			assert.equal(fs.existsSync(path.join(root, '.pending-update.json')), false);

			const backups = path.join(root, 'backups');
			assert.equal(findBackup('3.0.0', backups), null);
			const stamp = day => `2027-01-0${day}T10-00-00-000Z`;
			for (const name of [`3.0.0-from-2.4.1-${stamp(1)}`, `3.0.0-from-3.0.0-beta.2-${stamp(2)}`, `3.0.0-beta.2-${stamp(3)}`, 'party']) fs.mkdirSync(path.join(backups, `pre-v${name}`), { recursive: true });
			assert.deepEqual(findBackup('3.0.0', backups), { path: path.join(backups, `pre-v3.0.0-from-3.0.0-beta.2-${stamp(2)}`), from_version: '3.0.0-beta.2' });
			assert.deepEqual(findBackup('3.0.0-beta.2', backups), { path: path.join(backups, `pre-v3.0.0-beta.2-${stamp(3)}`), from_version: null });
			assert.equal(findBackup('3.0.1', backups), null);
		});
	});

	describe('secrets in errors and logs', () => {
		const SECRET = 'secret-token-123';

		it('throws request errors without the request, but with what callers read', async () => {
			handleRequest = (req, res) => res.writeHead(401).end('{"message":"denied"}');
			const error = await Utils.getAsJSON(`${remoteUrl}/helix?key=${SECRET}`, { headers: { Authorization: `Bearer ${SECRET}` } }).catch(err => err);

			assert.ok(error instanceof Error);
			assert.equal(error.response.statusCode, 401);
			assert.match(error.message, /401/);
			assert.doesNotMatch(inspect(error, { depth: Infinity, showHidden: true }), new RegExp(SECRET));

			const refused = await Utils.getAsJSON('http://127.0.0.1:1', { headers: { Authorization: `Bearer ${SECRET}` }, retry: { limit: 0 } }).catch(err => err);
			assert.equal(refused.code, 'ECONNREFUSED');
			assert.equal(refused.response, undefined);
			assert.doesNotMatch(inspect(refused, { depth: Infinity, showHidden: true }), new RegExp(SECRET));
		});

		it('keeps tokens out of the real log files and the console', () => {
			const cwd = path.join(tmpDir, 'logs');
			fs.mkdirSync(cwd);
			const script = `
				import http from 'node:http';
				const [{ default: got }, { default: pino }, { default: Utils }] = await Promise.all(${JSON.stringify([
					import.meta.resolve('got'),
					pathToFileURL(path.join(SERVER_DIR, 'src/utils/Pino.js')).href,
					pathToFileURL(path.join(SERVER_DIR, 'src/utils/index.js')).href,
				])}.map(file => import(file)));
				const server = http.createServer((req, res) => res.writeHead(401).end('{}')).listen(0, '127.0.0.1');
				await new Promise(resolve => server.once('listening', resolve));
				const url = 'http://127.0.0.1:' + server.address().port;
				const options = { headers: { Authorization: 'Bearer ${SECRET}' }, retry: { limit: 0 } };

				const err = await got(url, options).catch(error => error);
				pino.error(err);
				pino.error({ err }, 'with-err-key');
				pino.error({ error: err }, 'with-error-key');
				pino.error(new Error('with-cause', { cause: err }));
				pino.error(new AggregateError([err], 'with-aggregate'));
				pino.error(Object.assign(new Error('with-properties'), { code: 'KEPT_CODE', original: err, options, request: { options }, response: { request: { options } } }));
				pino.error(await Utils.getAsJSON(url, options).catch(error => error));
				server.close();`;
			const env = { ...process.env, NODE_ENV: '' };
			delete env.AOTV_LOG_SILENT;
			const { status, stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd, env, encoding: 'utf8' });
			assert.equal(status, 0, stderr);

			const log = fs.readFileSync(path.join(cwd, 'error.log'), 'utf8');
			for (const output of [log, stdout, stderr]) assert.equal(output.includes(SECRET), false, 'a token was logged');
			for (const text of ['with-err-key', 'with-error-key', 'with-cause', 'with-aggregate', 'with-properties', 'KEPT_CODE', '401', 'Error in Utils.request: GET 127.0.0.1']) assert.ok(log.includes(text), `${text} is not in the log`);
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
