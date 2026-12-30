import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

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

describe('the real server process', () => {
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
	// A copy of the launcher with tiny releases: v1 asks for the update, v2 is the staged version
	const install = (name, v2) => {
		const root = path.join(tmpDir, name);
		const staged = path.join(root, '.update-staging', 'release');
		for (const dir of ['src/utils', 'data', '.update-staging/release/src/utils']) fs.mkdirSync(path.join(root, dir), { recursive: true });
		for (const dir of [root, staged]) {
			fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
			fs.copyFileSync(path.join(SERVER_DIR, 'index.js'), path.join(dir, 'index.js'));
			fs.copyFileSync(path.join(SERVER_DIR, 'src/utils/Restart.js'), path.join(dir, 'src/utils/Restart.js'));
		}
		fs.writeFileSync(path.join(root, 'data/user.txt'), 'mine');
		fs.writeFileSync(path.join(root, 'src/main.js'), `
			import fs from 'node:fs';
			import { APPLY_UPDATE_EXIT_CODE } from './utils/Restart.js';
			process.exit(fs.existsSync('.update-rollback.json') ? 0 : APPLY_UPDATE_EXIT_CODE);`);
		fs.writeFileSync(path.join(staged, 'src/main.js'), v2);
		fs.writeFileSync(path.join(root, '.pending-update.json'), JSON.stringify({ from_version: '1', to_version: '2', staged_dir: staged }));
		return root;
	};
	const run = root => new Promise(resolve => {
		const env = { ...process.env };
		delete env.NODE_TEST_CONTEXT;
		spawn(process.execPath, ['index.js'], { cwd: root, env, stdio: 'ignore' }).once('exit', resolve);
	});

	it('swaps in the new version, keeps user data and backs it up', async () => {
		const root = install('success', 'process.send({ type: "ready" }); setTimeout(() => process.exit(0), 300);');
		assert.equal(await run(root), 0);
		assert.match(fs.readFileSync(path.join(root, 'src/main.js'), 'utf8'), /ready/);
		assert.equal(fs.readFileSync(path.join(root, 'data/user.txt'), 'utf8'), 'mine');
		assert.equal(fs.readdirSync(path.join(root, 'backups')).length, 1);
		for (const leftover of ['.pending-update.json', '.update-staging', '.update-previous']) assert.equal(fs.existsSync(path.join(root, leftover)), false, leftover);
	});

	it('rolls back code and data when the new version does not start', async () => {
		const root = install('rollback', 'import fs from "node:fs"; fs.writeFileSync("data/user.txt", "broken"); process.exit(1);');
		assert.equal(await run(root), 0);
		assert.match(fs.readFileSync(path.join(root, 'src/main.js'), 'utf8'), /APPLY_UPDATE_EXIT_CODE/);
		assert.equal(fs.readFileSync(path.join(root, 'data/user.txt'), 'utf8'), 'mine');
		assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.update-rollback.json'), 'utf8')).to_version, '2');
	});
});
