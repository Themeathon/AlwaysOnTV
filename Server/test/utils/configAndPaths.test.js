import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-config-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { default: Config, mergeDefaults } = await import('../../src/utils/Config.js');
const { createPaths, ensureDataDir, PATHS } = await import('../../src/utils/Paths.js');

describe('Config and Paths', () => {
	after(async () => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('mergeDefaults', () => {
		it('preserves user values including falsy ones and fills missing nested keys', () => {
			const defaults = {
				enabled: true,
				count: 10,
				label: 'default',
				nested: {
					a: 1,
					b: 2,
					deep: { x: 'yes', y: [1, 2] },
				},
			};
			const target = {
				enabled: false,
				count: 0,
				label: '',
				nested: { a: 42 },
			};

			const changed = mergeDefaults(target, defaults);
			assert.equal(changed, true);
			assert.deepEqual(target, {
				enabled: false,
				count: 0,
				label: '',
				nested: {
					a: 42,
					b: 2,
					deep: { x: 'yes', y: [1, 2] },
				},
			});

			// Cloned, not aliased to defaults
			target.nested.deep.y.push(3);
			assert.deepEqual(defaults.nested.deep.y, [1, 2]);

			// Second merge reports no changes
			assert.equal(mergeDefaults(target, defaults), false);
		});
	});

	describe('Config', () => {
		it('redirects PATHS to isolated temp directories ', async () => {
			assert.equal(PATHS.dataDir, path.resolve(process.env.AOTV_DATA_DIR));
			assert.equal(PATHS.cacheDownloadsDir, path.resolve(process.env.AOTV_CACHE_DIR));
		});

		it('loads defaults, persists getters/setters to disk, and survives reload', () => {
			assert.equal(Config.password, 'AlwaysOnTV');
			assert.equal(Config.passwordEnabled, true);
			assert.equal(Config.maxVideoQuality, 1080);

			Config.maxVideoQuality = 720;
			Config.useRandomPlaylist = false;
			Config.prefetchQueueAmount = 3;
			Config.youtubePlaybackMode = 'download';
			Config.localMediaFallback = true;
			Config.updateCheckEnabled = false;
			Config.dismissedUpdateVersion = 'v9.9.9';

			const raw = JSON.parse(fs.readFileSync(PATHS.config, 'utf8'));
			assert.equal(raw.max_video_quality, 720);
			assert.equal(raw.use_random_playlist, false);
			assert.equal(raw.prefetch_queue_amount, 3);
			assert.equal(raw.youtube_playback_mode, 'download');
			assert.equal(raw.local_media_fallback, true);
			assert.equal(raw.update_check.enabled, false);
			assert.equal(raw.update_check.dismissed_version, 'v9.9.9');

			Config.load();
			assert.equal(Config.maxVideoQuality, 720);
			assert.equal(Config.useRandomPlaylist, false);
			assert.equal(Config.prefetchQueueAmount, 3);
			assert.equal(Config.youtubePlaybackMode, 'download');
			assert.equal(Config.localMediaFallback, true);
			assert.equal(Config.updateCheckEnabled, false);
			assert.equal(Config.dismissedUpdateVersion, 'v9.9.9');
		});

		it('carries the clock of the stream info over to the whole app, once', () => {
			const write = change => {
				const data = JSON.parse(fs.readFileSync(PATHS.config, 'utf8'));
				change(data);
				fs.writeFileSync(PATHS.config, JSON.stringify(data));
				Config.load();
				return JSON.parse(fs.readFileSync(PATHS.config, 'utf8'));
			};
			const before = (clock, template) => write(data => {
				data.config_version = 1;
				delete data.formats;
				Object.assign(data.stream_info, { clock, template });
			});

			assert.equal(before('24h', 'a').formats.clock, '24h');
			const saved = before('12h', 'mine');
			assert.deepEqual(saved.formats, { date: 'D MMM YYYY', clock: '12h', week_start: 1 });
			assert.deepEqual([saved.config_version, saved.stream_info.template, 'clock' in saved.stream_info], [2, 'mine', false]);

			// From before there was any stream info
			const old = write(data => {
				data.config_version = 1;
				delete data.formats;
				delete data.stream_info;
			});
			assert.deepEqual([old.formats.clock, old.stream_info.files_enabled], ['24h', false]);
		});

		it('evaluates isAuthorized across enabled, disabled, and empty password states', () => {
			Config.password = 'secret123';
			Config.passwordEnabled = true;
			assert.equal(Config.isAuthorized('secret123'), true);
			assert.equal(Config.isAuthorized('wrong'), false);
			assert.equal(Config.isAuthorized(undefined), false);

			Config.passwordEnabled = false;
			assert.equal(Config.isAuthorized('wrong'), true);
			assert.equal(Config.isAuthorized(undefined), true);

			Config.passwordEnabled = true;
			Config.data.password = '';
			assert.equal(Config.isAuthorized('anything'), true);

			// Hand-edited values that are not strings
			for (const password of [12345, 0]) {
				Config.data.password = password;
				assert.equal(Config.isAuthorized(String(password)), true);
				assert.equal(Config.isAuthorized('wrong'), false);
			}

			// Restore defaults
			Config.data.password = 'AlwaysOnTV';
			Config.save();
		});

		it('accepts the password raw and URL-encoded, and nothing that is not a string', () => {
			Config.data.password = 'p@ss 100% ü€';
			assert.equal(Config.isAuthorized('p@ss 100% ü€'), true);
			assert.equal(Config.isAuthorized(encodeURIComponent('p@ss 100% ü€')), true);
			for (const value of ['%', '%zz', null, 5, {}, ['p@ss 100% ü€']]) assert.equal(Config.isAuthorized(value), false);

			Config.data.password = 'AlwaysOnTV';
			Config.save();
		});

		it('keeps config.json readable only for its owner', { skip: process.platform === 'win32' }, () => {
			fs.chmodSync(PATHS.config, 0o644);
			Config.maxVideoQuality = 1080;
			assert.equal(fs.statSync(PATHS.config).mode & 0o777, 0o600);
		});
	});

	describe('ensureDataDir legacy migration', () => {
		it('creates directories and skips migration when skipLegacyMigration is true', () => {
			const fakeServer = path.join(tmpDir, 'skip-server');
			const fakeData = path.join(fakeServer, 'data');
			fs.mkdirSync(fakeServer, { recursive: true });
			fs.writeFileSync(path.join(fakeServer, 'config.json'), '{"legacy":true}');

			const paths = createPaths(fakeServer, fakeData);
			const migrated = ensureDataDir(paths, { skipLegacyMigration: true });

			assert.deepEqual(migrated, []);
			assert.equal(fs.existsSync(paths.dataDir), true);
			assert.equal(fs.existsSync(paths.thumbnailsDir), true);
			assert.equal(fs.existsSync(path.join(fakeServer, 'config.json')), true);
			assert.equal(fs.existsSync(paths.config), false);
		});

		it('migrates legacy root files and public/thumbnails without clobbering existing data files', () => {
			const fakeServer = path.join(tmpDir, 'migrate-server');
			const fakeData = path.join(fakeServer, 'data');
			const legacyThumbs = path.join(fakeServer, 'public', 'thumbnails');

			fs.mkdirSync(fakeData, { recursive: true });
			fs.mkdirSync(legacyThumbs, { recursive: true });

			fs.writeFileSync(path.join(fakeServer, 'data.db'), 'legacy-db');
			fs.writeFileSync(path.join(fakeServer, 'config.json'), 'legacy-config');
			fs.writeFileSync(path.join(fakeServer, 'queue.json'), 'legacy-queue');
			fs.writeFileSync(path.join(fakeServer, 'history.json'), 'legacy-history');
			fs.writeFileSync(path.join(fakeServer, 'cookies.txt'), 'legacy-cookies');

			// Pre-existing config.json must NOT be clobbered
			fs.writeFileSync(path.join(fakeData, 'config.json'), 'existing-config');

			fs.writeFileSync(path.join(legacyThumbs, 'a.png'), 'thumb-a');
			fs.writeFileSync(path.join(legacyThumbs, 'b.png'), 'thumb-b');

			const paths = createPaths(fakeServer, fakeData);
			const migrated = ensureDataDir(paths, { skipLegacyMigration: false });

			assert.ok(migrated.includes('data.db'));
			assert.ok(migrated.includes('queue.json'));
			assert.ok(migrated.includes('history.json'));
			assert.ok(migrated.includes('cookies.txt'));
			assert.ok(!migrated.includes('config.json'));
			assert.ok(migrated.includes('thumbnails (2)'));

			assert.equal(fs.readFileSync(paths.db, 'utf8'), 'legacy-db');
			assert.equal(fs.readFileSync(paths.config, 'utf8'), 'existing-config');
			assert.equal(fs.readFileSync(path.join(fakeServer, 'config.json'), 'utf8'), 'legacy-config');
			assert.equal(fs.readFileSync(path.join(paths.thumbnailsDir, 'a.png'), 'utf8'), 'thumb-a');
			assert.equal(fs.readFileSync(path.join(paths.thumbnailsDir, 'b.png'), 'utf8'), 'thumb-b');
			assert.equal(fs.existsSync(legacyThumbs), false);
		});
	});
});
