import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

import { APPLY_UPDATE_EXIT_CODE, RESTART_EXIT_CODE } from './src/utils/Restart.js';

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(SERVER_DIR, 'data');
const BACKUPS_DIR = path.join(SERVER_DIR, 'backups');
const STAGING_DIR = path.join(SERVER_DIR, '.update-staging');
const PREVIOUS_DIR = path.join(SERVER_DIR, '.update-previous');
const PENDING_FILE = path.join(SERVER_DIR, '.pending-update.json');
const ROLLBACK_FILE = path.join(SERVER_DIR, '.update-rollback.json');

const READY_TIMEOUT_MS = 30_000;
const MAX_BACKUPS = 3;

// Persistent user data and runtime folders that are never overwritten during a code swap
const PRESERVED_ENTRIES = new Set([
	'data',
	'backups',
	'bin',
	'cache_downloads',
	'.update-staging',
	'.update-previous',
	'.pending-update.json',
	'.update-rollback.json',
	'info.log',
	'error.log',
]);

let child;

function movePath (from, to) {
	try {
		fs.renameSync(from, to);
	}
	catch {
		fs.cpSync(from, to, { recursive: true });
		fs.rmSync(from, { recursive: true, force: true });
	}
}

function backupData (toVersion) {
	if (!fs.existsSync(DATA_DIR)) return null;

	fs.mkdirSync(BACKUPS_DIR, { recursive: true });
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const backupPath = path.join(BACKUPS_DIR, `pre-${toVersion}-${stamp}`);
	fs.cpSync(DATA_DIR, backupPath, { recursive: true });

	const existing = fs.readdirSync(BACKUPS_DIR)
		.map(name => ({ name, full: path.join(BACKUPS_DIR, name), mtime: fs.statSync(path.join(BACKUPS_DIR, name)).mtimeMs }))
		.sort((a, b) => b.mtime - a.mtime);
	for (const old of existing.slice(MAX_BACKUPS)) {
		fs.rmSync(old.full, { recursive: true, force: true });
	}

	return backupPath;
}

function swapToStaged (pending) {
	const backupPath = backupData(pending.to_version);

	fs.rmSync(PREVIOUS_DIR, { recursive: true, force: true });
	fs.mkdirSync(PREVIOUS_DIR, { recursive: true });

	for (const entry of fs.readdirSync(SERVER_DIR)) {
		if (PRESERVED_ENTRIES.has(entry)) continue;
		movePath(path.join(SERVER_DIR, entry), path.join(PREVIOUS_DIR, entry));
	}

	for (const entry of fs.readdirSync(pending.staged_dir)) {
		if (PRESERVED_ENTRIES.has(entry)) continue;
		movePath(path.join(pending.staged_dir, entry), path.join(SERVER_DIR, entry));
	}

	return { ...pending, backup_path: backupPath };
}

function rollbackUpdate (activeUpdate, reason) {
	process.stderr.write(`Update to ${activeUpdate.to_version} failed (${reason}), rolling back...\n`);

	if (fs.existsSync(PREVIOUS_DIR)) {
		for (const entry of fs.readdirSync(SERVER_DIR)) {
			if (PRESERVED_ENTRIES.has(entry)) continue;
			fs.rmSync(path.join(SERVER_DIR, entry), { recursive: true, force: true });
		}
		for (const entry of fs.readdirSync(PREVIOUS_DIR)) {
			movePath(path.join(PREVIOUS_DIR, entry), path.join(SERVER_DIR, entry));
		}
		fs.rmSync(PREVIOUS_DIR, { recursive: true, force: true });
	}

	if (activeUpdate.backup_path && fs.existsSync(activeUpdate.backup_path)) {
		fs.rmSync(DATA_DIR, { recursive: true, force: true });
		fs.cpSync(activeUpdate.backup_path, DATA_DIR, { recursive: true });
	}

	fs.rmSync(STAGING_DIR, { recursive: true, force: true });
	fs.rmSync(PENDING_FILE, { force: true });
	fs.writeFileSync(ROLLBACK_FILE, JSON.stringify({
		from_version: activeUpdate.from_version,
		to_version: activeUpdate.to_version,
		reason,
		at: new Date().toISOString(),
	}, null, 2));
}

function cleanupUpdateArtifacts () {
	fs.rmSync(STAGING_DIR, { recursive: true, force: true });
	fs.rmSync(PREVIOUS_DIR, { recursive: true, force: true });
	fs.rmSync(PENDING_FILE, { force: true });
}

function run (activeUpdate = null) {
	let ready = false;
	let readyTimer = null;

	child = fork(new URL('./src/main.js', import.meta.url), process.argv.slice(2), { stdio: 'inherit' });

	if (activeUpdate) {
		readyTimer = setTimeout(() => {
			if (!ready) child.kill('SIGTERM');
		}, READY_TIMEOUT_MS);

		child.on('message', msg => {
			if (msg?.type === 'ready') {
				ready = true;
				clearTimeout(readyTimer);
				cleanupUpdateArtifacts();
				process.stdout.write(`AlwaysOnTV updated to ${activeUpdate.to_version}.\n`);
			}
		});
	}

	child.on('exit', (code, signal) => {
		clearTimeout(readyTimer);

		if (activeUpdate && !ready) {
			rollbackUpdate(activeUpdate, `new version exited before ready (code=${code}, signal=${signal})`);
			return run();
		}

		if (code === RESTART_EXIT_CODE) {
			process.stdout.write('Restarting AlwaysOnTV...\n');
			return run();
		}

		if (code === APPLY_UPDATE_EXIT_CODE && fs.existsSync(PENDING_FILE)) {
			try {
				const pending = JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8'));
				process.stdout.write(`Applying AlwaysOnTV update ${pending.to_version}...\n`);
				const applied = swapToStaged(pending);
				return run(applied);
			}
			catch (error) {
				process.stderr.write(`Failed to apply staged update: ${error.message}\n`);
				cleanupUpdateArtifacts();
				return run();
			}
		}

		process.exit(code ?? (signal ? 1 : 0));
	});
}

// Docker and systemd only signal the launcher, so pass it on
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => child?.kill(signal));
}

run();
