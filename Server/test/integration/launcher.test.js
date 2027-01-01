import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SERVER_DIR = fileURLToPath(new URL('../..', import.meta.url));
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-launcher-'));

async function until(check, message) {
	for (let i = 0; i < 200; i++) {
		if (await check()) return;
		await sleep(50);
	}
	assert.fail(message);
}

async function freePort() {
	const probe = net.createServer().listen(0, '127.0.0.1');
	await new Promise(resolve => { probe.once('listening', resolve); });
	const { port } = probe.address();
	await new Promise(resolve => { probe.close(resolve); });
	return port;
}

after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe('the real server process', { skip: process.platform === 'win32' && 'Windows has no SIGTERM, a kill ends the launcher without stopping the server' }, () => {
	it('starts, reloads an edited config, keeps its data over a restart, and stops on SIGTERM', async () => {
		const dataDir = path.join(tmpDir, 'data');
		const configPath = path.join(dataDir, 'config.json');
		const port = await freePort();
		fs.mkdirSync(dataDir, { recursive: true });
		fs.writeFileSync(configPath, JSON.stringify({ password: 'first', server: { port }, update_check: { enabled: false } }));

		const status = async (password, route = '/auth') => {
			try {
				return (await fetch(`http://127.0.0.1:${port}${route}`, { method: 'POST', headers: { 'authorization': password, 'content-type': 'application/json' }, body: route === '/auth' ? undefined : '{"prefetch_queue_amount":7}' })).status;
			} catch {
				return 0;
			}
		};
		const start = () => {
			const env = { ...process.env, AOTV_DATA_DIR: dataDir, AOTV_CACHE_DIR: path.join(tmpDir, 'cache'), AOTV_LOG_SILENT: '1' };
			delete env.NODE_ENV;
			delete env.NODE_TEST_CONTEXT;
			return spawn(process.execPath, ['index.js'], { cwd: SERVER_DIR, env, stdio: 'ignore' });
		};
		const stop = async child => {
			const exited = new Promise(resolve => { child.once('exit', resolve); });
			child.kill('SIGTERM');
			await exited;
		};
		const edit = change => {
			const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
			fs.writeFileSync(configPath, JSON.stringify({ ...config, ...change }));
		};

		let child = start();
		try {
			await until(async () => await status('first') === 200, 'the server did not start');

			edit({ password: 'second' });
			await until(async () => await status('second') === 200, 'an edited config.json was not reloaded');

			// The server's own save must not stop it from noticing the next edit
			assert.equal(await status('second', '/api/settings'), 200);
			await sleep(1500);
			edit({ password: 'third' });
			await until(async () => await status('third') === 200, 'the edit after a save was not reloaded');

			// A half-finished edit must not take the server down
			fs.writeFileSync(configPath, '{ "password": ');
			await sleep(1500);
			assert.equal(await status('third'), 200);
			assert.equal(await status('third', '/api/settings'), 200);

			await stop(child);
			child = start();
			await until(async () => await status('third') === 200, 'the server did not restart with its data');
			assert.equal(JSON.parse(fs.readFileSync(configPath, 'utf8')).prefetch_queue_amount, 7);
		} finally {
			if (child.exitCode === null) await stop(child);
		}
	});
});

describe('release swap', () => {
	const write = (root, files) => {
		for (const [name, content] of Object.entries(files)) {
			fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
			fs.writeFileSync(path.join(root, name), content);
		}
	};
	const read = (root, name) => fs.readFileSync(path.join(root, name), 'utf8');
	const exists = (root, name) => fs.existsSync(path.join(root, name));
	const rollback = root => JSON.parse(read(root, '.update-rollback.json'));

	const USER_FILES = {
		'data/user.txt': 'mine',
		'my-videos/clip.mp4': 'clip',
		'notes.txt': 'notes',
		'public/overlay.html': 'overlay',
		'public/overlays/style.css': 'style',
		'backups/my-own.zip': 'backup',
	};
	// v2 ships these for the first time, so what is there already belongs to the user
	const COLLISIONS = { 'docs/mine.txt': 'docs', 'public/sounds/mine.mp3': 'sound' };
	const release = version => ({
		'package.json': `{"type":"module","version":"${version}"}`,
		'index.js': fs.readFileSync(path.join(SERVER_DIR, 'index.js'), 'utf8'),
		'src/utils/Restart.js': fs.readFileSync(path.join(SERVER_DIR, 'src/utils/Restart.js'), 'utf8'),
		[`src/only-v${version}.js`]: '',
		'public/index.html': `v${version}`,
		[`public/assets/app-v${version}.js`]: '',
		[`node_modules/v${version}/index.js`]: '',
	});

	// A copy of the launcher with tiny releases: v1 asks for the update, v2 is the staged version
	const install = (name, v2) => {
		const root = path.join(tmpDir, name);
		const staged = path.join(root, '.update-staging', 'release');
		write(root, {
			...release(1),
			...USER_FILES,
			...COLLISIONS,
			'src/main.js': `
				import fs from 'node:fs';
				import { APPLY_UPDATE_EXIT_CODE } from './utils/Restart.js';
				process.exit(fs.existsSync('.update-rollback.json') || !fs.existsSync('.pending-update.json') ? 0 : APPLY_UPDATE_EXIT_CODE);`,
			'.pending-update.json': JSON.stringify({ from_version: '1', to_version: '2', staged_dir: staged }),
		});
		write(staged, { ...release(2), 'src/main.js': v2, 'public/new.html': 'v2', 'new-folder/file.js': '', 'new-file.txt': '', 'docs/guide.txt': 'v2', 'public/sounds/bell.mp3': 'v2' });
		return root;
	};

	// Breaks file operations of the launcher that read from one path, given relative to the install folder
	const faults = path.join(tmpDir, 'faults.mjs');
	write(tmpDir, { 'faults.mjs': `
		import fs from 'node:fs';
		import path from 'node:path';
		const { FAULT, FAULT_PATH, FAULT_EXDEV } = process.env;
		const { renameSync, cpSync } = fs;
		const fail = (code, from) => { throw Object.assign(new Error(code + ': ' + from), { code }); };
		const check = from => {
			if (!FAULT_PATH || path.resolve(from) !== path.resolve(FAULT_PATH)) return;
			if (FAULT === 'crash') process.kill(process.pid, 'SIGKILL');
			fail('EBUSY', from);
		};
		fs.renameSync = (from, to) => {
			if (FAULT_EXDEV && path.dirname(from) !== path.dirname(to) && fs.statSync(from).isDirectory()) fail('EXDEV', from);
			check(from);
			renameSync(from, to);
		};
		fs.cpSync = (from, to, options) => {
			if (FAULT === 'partial' && path.resolve(from) === path.resolve(FAULT_PATH)) {
				fs.mkdirSync(to, { recursive: true });
				fs.writeFileSync(path.join(to, 'half-copied.js'), '');
				fail('ENOSPC', from);
			}
			check(from);
			cpSync(from, to, options);
		};` });
	const run = (root, fault, at, exdev = '', preload = faults) => new Promise(resolve => {
		const env = { ...process.env, FAULT: fault ?? '', FAULT_PATH: at ?? '', FAULT_EXDEV: exdev };
		delete env.NODE_TEST_CONTEXT;
		const args = fault || exdev ? ['--import', pathToFileURL(preload).href] : [];
		spawn(process.execPath, [...args, 'index.js'], { cwd: root, env, stdio: 'ignore' }).once('exit', resolve);
	});

	const assertUserFiles = root => {
		for (const [name, content] of Object.entries(USER_FILES)) {
			assert.ok(exists(root, name), `${name} is gone`);
			assert.equal(read(root, name), content, name);
		}
	};
	const assertVersion = (root, version) => {
		for (const [name, content] of Object.entries(COLLISIONS)) {
			const parent = path.dirname(path.dirname(name));
			const folder = path.basename(path.dirname(name));
			const kept = fs.readdirSync(path.join(root, parent)).filter(item => item.startsWith(`${folder}.user-`));
			assert.equal(kept.length, version === 2 ? 1 : 0, `${folder}: ${kept}`);
			assert.equal(read(root, path.join(parent, kept[0] ?? folder, path.basename(name))), content);
			assert.deepEqual(fs.readdirSync(path.join(root, parent, folder)).includes(path.basename(name)), version === 1);
		}
		assert.equal(exists(root, 'docs/guide.txt'), version === 2);
		assert.equal(exists(root, 'public/sounds/bell.mp3'), version === 2);
		const other = version === 1 ? 2 : 1;
		assert.equal(JSON.parse(read(root, 'package.json')).version, String(version));
		assert.equal(read(root, 'public/index.html'), `v${version}`);
		for (const name of [`src/only-v${version}.js`, `public/assets/app-v${version}.js`, `node_modules/v${version}/index.js`]) assert.ok(exists(root, name), `${name} is missing`);
		for (const name of [`src/only-v${other}.js`, `public/assets/app-v${other}.js`, `node_modules/v${other}`, 'src/half-copied.js']) assert.equal(exists(root, name), false, `${name} was left behind`);
		for (const name of ['public/new.html', 'new-folder', 'new-file.txt']) assert.equal(exists(root, name), version === 2, name);
	};
	const assertClean = root => {
		for (const name of ['.pending-update.json', '.update-staging', '.update-previous', '.update-partial', 'public/.update-partial']) assert.equal(exists(root, name), false, `${name} was left behind`);
	};
	const assertUndone = (root, reason) => {
		assertVersion(root, 1);
		assertUserFiles(root);
		assertClean(root);
		assert.equal(rollback(root).to_version, '2');
		assert.match(rollback(root).reason, reason);
	};

	const STARTS = 'process.send({ type: "ready" }); setTimeout(() => process.exit(0), 300);';
	const BROKEN = 'import fs from "node:fs"; fs.writeFileSync("data/user.txt", "broken"); fs.writeFileSync("data/added.txt", ""); process.exit(1);';

	it('swaps in the new version, keeps user files and backs up the data', async () => {
		const root = install('success', STARTS);
		assert.equal(await run(root), 0);
		assertVersion(root, 2);
		assertUserFiles(root);
		assertClean(root);
		assert.equal(fs.readdirSync(path.join(root, 'backups')).filter(name => name.startsWith('pre-2-')).length, 1);
	});

	it('updates where folders cannot be renamed, such as inside a Docker image', async () => {
		const root = install('exdev', STARTS);
		assert.equal(await run(root, null, null, '1'), 0);
		assertVersion(root, 2);
		assertUserFiles(root);
		assertClean(root);
	});

	it('rolls back code and data when the new version does not start', async () => {
		const root = install('rollback', BROKEN);
		assert.equal(await run(root), 0);
		assertUndone(root, /exited before ready \(code=1/);
		assert.equal(exists(root, 'data/added.txt'), false);
	});

	for (const [name, at] of [
		['moving out a folder', 'src'],
		['moving out a file', 'package.json'],
		['placing a new folder', '.update-staging/release/src'],
		['placing a new file', '.update-staging/release/index.js'],
		['placing something in public/', '.update-staging/release/public/new.html'],
		['backing up the data', 'data'],
	]) {
		it(`undoes the whole swap when ${name} fails`, async () => {
			const root = install(`locked-${name.replace(/\W+/g, '-')}`, STARTS);
			assert.equal(await run(root, 'locked', path.join(root, at)), 0, 'the old version did not run again');
			assertUndone(root, /EBUSY/);
		});
	}

	for (const at of ['src', '.update-staging/release/src']) {
		it(`undoes the whole swap when the disk is full halfway through copying ${at}`, async () => {
			const root = install(`partial-${at.replace(/\W+/g, '-')}`, STARTS);
			assert.equal(await run(root, 'partial', path.join(root, at), '1'), 0, 'the old version did not run again');
			assertUndone(root, /ENOSPC/);
		});
	}

	for (const at of ['src', '.update-staging/release/src', '.update-staging/release/package.json', '.update-staging/release/public/assets']) {
		it(`restores the old version at the next start after a crash at ${at}`, async () => {
			const root = install(`crash-${at.replace(/\W+/g, '-')}`, STARTS);
			assert.notEqual(await run(root, 'crash', path.join(root, at)), 0);
			assert.ok(exists(root, '.update-previous'));
			assert.equal(await run(root), 0, 'the old version did not run again');
			assertUndone(root, /interrupted/);
		});
	}

	it('finishes a rollback at the next start after a crash in the middle of it', async () => {
		const root = install('crash-rollback', BROKEN);
		assert.notEqual(await run(root, 'crash', path.join(root, '.update-previous/src')), 0);
		assert.equal(await run(root), 0);
		assertUndone(root, /exited before ready/);
		assert.equal(exists(root, 'data/added.txt'), false);
	});

	it('still rolls back a broken version when the launcher died while trying it', async () => {
		const root = install('crash-trial', `
			import fs from 'node:fs';
			const again = fs.existsSync('data/tried');
			fs.writeFileSync('data/tried', '');
			if (!again) process.kill(process.ppid, 'SIGKILL');
			process.exit(1);`);
		assert.notEqual(await run(root), 0);
		assert.equal(await run(root), 0);
		assertUndone(root, /exited before ready/);
		assert.equal(exists(root, 'data/tried'), false);
	});

	it('does not start a half-restored version, and finishes the rollback at the next start', async () => {
		const root = install('rollback-step', BROKEN);
		const locked = path.join(root, '.update-previous/public/assets');
		for (let i = 0; i < 2; i++) {
			assert.equal(await run(root, 'locked', locked), 1);
			assert.ok(exists(root, '.update-previous/public/assets/app-v1.js'), 'the only copy was deleted');
			assert.ok(exists(root, 'src/only-v1.js'));
			assertUserFiles(root);
		}

		// The data was restored already: a retry must not undo what happened since
		write(root, { 'data/later.txt': 'later' });
		assert.equal(await run(root), 0);
		assertUndone(root, /exited before ready/);
		assert.equal(read(root, 'data/later.txt'), 'later');
	});

	it('restores the data at the next start when that failed the first time', async () => {
		const root = install('data-restore', BROKEN);
		assert.equal(await run(root, 'locked', path.join(root, 'data/.restore/user.txt')), 1);
		assert.equal(await run(root), 0);
		assertUndone(root, /exited before ready/);
	});

	it('only deletes backups it made itself', async () => {
		const root = install('backups', STARTS);
		const old = Array.from({ length: 4 }, (_, i) => `backups/pre-1-2020-01-0${i + 1}T00-00-00-000Z`);
		write(root, { ...Object.fromEntries(old.map(name => [`${name}/user.txt`, ''])), 'backups/pre-party/a.txt': 'a', 'backups/b/b.txt': 'b' });
		assert.equal(await run(root), 0);
		assertUserFiles(root);
		assert.ok(exists(root, 'backups/pre-party/a.txt') && exists(root, 'backups/b/b.txt'));
		assert.equal(fs.readdirSync(path.join(root, 'backups')).filter(name => /^pre-[12]-/.test(name)).length, 3);
	});

	it('keeps the newest backup of a finished version besides the three newest', async () => {
		const root = install('stable-backup', STARTS);
		const names = ['3.0.1-from-3.0.0', '3.1.0-beta.1-from-3.0.1', '3.1.0-beta.2-from-3.1.0-beta.1', '3.1.0-beta.3-from-3.1.0-beta.2', '3.1.0-beta.4-from-3.1.0-beta.3']
			.map((name, i) => `pre-v${name}-2020-01-0${i + 1}T00-00-00-000Z`);
		names.forEach((name, i) => {
			write(root, { [`backups/${name}/user.txt`]: '' });
			fs.utimesSync(path.join(root, 'backups', name), i + 1, i + 1);
		});
		write(root, { '.pending-update.json': JSON.stringify({ ...JSON.parse(read(root, '.pending-update.json')), from_version: '3.1.0-beta.4' }) });
		assert.equal(await run(root), 0);
		const kept = fs.readdirSync(path.join(root, 'backups')).filter(name => name.endsWith('Z'));
		assert.equal(kept.length, 4);
		assert.deepEqual(kept.filter(name => names.includes(name)), [names[1], names[3], names[4]]);
	});

	it('stops when asked to while the new version starts, and tries it again at the next start', { skip: process.platform === 'win32' && 'Windows has no SIGTERM' }, async () => {
		for (const signal of ['SIGTERM', 'SIGINT']) {
			const root = install(`stop-${signal}`, `
				import fs from 'node:fs';
				if (fs.existsSync('data/tried')) { process.send({ type: 'ready' }); setTimeout(() => process.exit(0), 100); }
				else { fs.writeFileSync('data/tried', ''); process.kill(process.ppid, '${signal}'); setTimeout(() => {}, 10_000); }`);
			assert.equal(await run(root), 1);
			assert.equal(exists(root, '.update-rollback.json'), false);
			assert.equal(await run(root), 0);
			assertVersion(root, 2);
			assertClean(root);
		}
	});

	it('keeps what an older launcher left in .update-previous', async () => {
		const root = install('older-leftover', STARTS);
		write(root, { '.update-previous/my-old-videos/clip.mp4': 'old clip' });
		assert.equal(await run(root), 0);
		assertVersion(root, 2);
		const kept = fs.readdirSync(root).filter(name => name.startsWith('.update-previous-'));
		assert.equal(kept.length, 1);
		assert.equal(read(root, `${kept[0]}/my-old-videos/clip.mp4`), 'old clip');
	});

	// Throws or dies around the n-th file operation of the launcher
	const countedFaults = path.join(tmpDir, 'counted-faults.mjs');
	write(tmpDir, { 'counted-faults.mjs': `
		import fs from 'node:fs';
		const { FAULT, FAULT_PATH } = process.env;
		let count = 0;
		if (process.argv[1].endsWith('index.js')) {
			for (const name of ['renameSync', 'cpSync', 'mkdirSync', 'rmSync', 'writeFileSync', 'readFileSync', 'readdirSync', 'lstatSync']) {
				const original = fs[name];
				const reads = /^(read|lstat)/.test(name);
				fs[name] = (...args) => {
					const hit = ++count === Number(FAULT_PATH);
					const fail = () => { throw Object.assign(new Error('EPERM: ' + name + ' ' + args[0]), { code: 'EPERM' }); };
					if (hit && FAULT === 'kill') process.kill(process.pid, 'SIGKILL');
					if (hit && FAULT === 'before') fail();
					const result = original(...args);
					if (hit && FAULT === 'after' && !reads) fail();
					return result;
				};
			}
			if (FAULT === 'count') process.on('exit', () => fs.writeFileSync('count.txt', String(count)));
		}` });

	for (const [outcome, main] of [['succeeds', STARTS.replace('300', '0')], ['is rolled back', BROKEN]]) {
		it(`is whole after one restart, whichever file operation fails while an update ${outcome}`, async () => {
			const id = outcome.replaceAll(' ', '-');
			const counted = install(`matrix-${id}`, main);
			assert.equal(await run(counted, 'count', null, '', countedFaults), 0);
			const total = Number(read(counted, 'count.txt'));
			assert.ok(total > 50, `only ${total} operations were counted`);

			// MATRIX_STEP=1 tries every operation; a full run takes minutes on slow machines
			const step = Number(process.env.MATRIX_STEP) || 3;
			const cases = ['before', 'after', 'kill'].flatMap((fault, offset) => Array.from({ length: Math.ceil((total - offset) / step) }, (_, i) => [fault, 1 + offset % step + i * step]));
			const problems = [];
			await Promise.all(Array.from({ length: os.availableParallelism() }, async () => {
				for (let next = cases.pop(); next; next = cases.pop()) {
					const [fault, at] = next;
					const root = install(`matrix-${id}-${fault}-${at}`, main);
					const first = await run(root, fault, at, '', countedFaults);
					try {
						assert.equal(await run(root), 0, 'the restart failed');
						const { version } = JSON.parse(read(root, 'package.json'));
						assertVersion(root, Number(version));
						assertUserFiles(root);
						assert.equal(exists(root, 'data/added.txt'), false, 'data of the broken version is left');
						if (outcome === 'is rolled back') assert.equal(version, '1');
						fs.rmSync(root, { recursive: true, force: true });
					} catch (error) {
						problems.push(`${fault} ${at} (first exit ${first}): ${error.message}`);
					}
				}
			}));
			assert.deepEqual(problems, []);
		});
	}

	it('uses the same exit codes in the launcher and the server', async () => {
		const launcher = fs.readFileSync(path.join(SERVER_DIR, 'index.js'), 'utf8');
		for (const [name, code] of Object.entries(await import('../../src/utils/Restart.js'))) {
			assert.match(launcher, new RegExp(`^const ${name} = ${code};$`, 'm'));
		}
	});
});
