import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

// Copies of src/utils/Restart.js: this file must start while src/ is missing, to undo an interrupted update
const RESTART_EXIT_CODE = 75;
const APPLY_UPDATE_EXIT_CODE = 76;

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(SERVER_DIR, 'data');
const BACKUPS_DIR = path.join(SERVER_DIR, 'backups');
const STAGING_DIR = path.join(SERVER_DIR, '.update-staging');
const PREVIOUS_DIR = path.join(SERVER_DIR, '.update-previous');
// What the running update has replaced; it exists until the update has succeeded or is fully undone
const SWAP_FILE = path.join(PREVIOUS_DIR, '.swap.json');
const PENDING_FILE = path.join(SERVER_DIR, '.pending-update.json');
const ROLLBACK_FILE = path.join(SERVER_DIR, '.update-rollback.json');

const READY_TIMEOUT_MS = 30_000;
const MAX_BACKUPS = 3;

// Persistent user data and runtime folders that are never overwritten during a code swap
const PRESERVED_ENTRIES = [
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
];

// What this release ships, checked by scripts/test-release-package.js. Anything else belongs to the user.
const RELEASE_ENTRIES = [
	'LICENSE',
	'README.md',
	'index.js',
	'jsconfig.json',
	'migrations',
	'node_modules',
	'package-lock.json',
	'package.json',
	'public/assets',
	'public/favicon.ico',
	'public/index.html',
	'scripts',
	'src',
];

let child;
let stopping = false;

const inServer = entry => path.join(SERVER_DIR, entry);
const inPrevious = entry => path.join(PREVIOUS_DIR, entry);
const partialOf = target => path.join(path.dirname(target), '.update-partial');
const isDirectory = target => Boolean(fs.lstatSync(target, { throwIfNoEntry: false })?.isDirectory());
// Unlike existsSync this throws when the answer is unknown, so an unreadable copy never counts as missing
const exists = target => fs.lstatSync(target, { throwIfNoEntry: false }) !== undefined;

const ignoresCase = process.platform === 'win32' || process.platform === 'darwin';
const findName = (names, name) => names.find(item => item === name || (ignoresCase && item.toLowerCase() === name.toLowerCase()));

function remove(target) {
	// Windows virus scanners briefly lock new files, so retry
	fs.rmSync(target, { recursive: true, force: true, maxRetries: 5 });
}

// The target only ever appears complete, also when the copy fails halfway
function copyPath(from, to) {
	const partial = partialOf(to);
	remove(partial);
	try {
		fs.cpSync(from, partial, { recursive: true, verbatimSymlinks: true });
		fs.renameSync(partial, to);
	} catch (error) {
		// Half a copy is of no use, and may be what filled the disk
		remove(partial);
		throw error;
	}
}

// May leave the source behind, which is removed with its folder at the end
function movePath(from, to) {
	if (isDirectory(from) || isDirectory(to)) remove(to);
	try {
		fs.renameSync(from, to);
	} catch (error) {
		// A locked original could be copied but not replaced afterwards, so stop while it is still whole
		if (to.startsWith(PREVIOUS_DIR) && error.code !== 'EXDEV') throw error;
		copyPath(from, to);
	}
}

// Any problem but a missing file is thrown: starting without knowing about an unfinished update could mix versions
function readSwap() {
	return exists(SWAP_FILE) ? JSON.parse(fs.readFileSync(SWAP_FILE, 'utf8')) : null;
}

function saveSwap(swap) {
	fs.writeFileSync(`${SWAP_FILE}.tmp`, JSON.stringify(swap, null, 2), { flush: true });
	fs.renameSync(`${SWAP_FILE}.tmp`, SWAP_FILE);
}

function backupData({ from_version, to_version }) {
	if (!exists(DATA_DIR)) return null;

	fs.mkdirSync(BACKUPS_DIR, { recursive: true });
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const backupPath = path.join(BACKUPS_DIR, `pre-${to_version}-from-${from_version}-${stamp}`);
	copyPath(DATA_DIR, backupPath);

	const existing = fs.readdirSync(BACKUPS_DIR)
		.filter(name => /^pre-.+-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/.test(name))
		.map(name => ({ name, full: path.join(BACKUPS_DIR, name), mtime: fs.statSync(path.join(BACKUPS_DIR, name)).mtimeMs }))
		.sort((a, b) => b.mtime - a.mtime);
	// The way back from a beta, however many betas came after it
	const lastStable = existing.find(({ name }) => /-from-[\d.]+-\d{4}-\d\d-\d\dT/.test(name));
	for (const old of existing.slice(MAX_BACKUPS)) {
		if (old !== lastStable) remove(old.full);
	}

	return backupPath;
}

// Copied next to the live data first, so a full disk cannot leave the user without any.
// The backup stays untouched, so this can start over after failing at any point.
function restoreData(backupPath) {
	const restored = path.join(DATA_DIR, '.restore');
	fs.mkdirSync(DATA_DIR, { recursive: true });
	remove(restored);
	copyPath(backupPath, restored);
	for (const entry of fs.readdirSync(DATA_DIR)) {
		if (entry !== '.restore') remove(path.join(DATA_DIR, entry));
	}
	for (const entry of fs.readdirSync(restored)) movePath(path.join(restored, entry), path.join(DATA_DIR, entry));
	remove(restored);
}

// Only what the release ships gets replaced. Users drop files into public/, so its entries count one by one.
function getReleaseEntries(stagedDir) {
	return fs.readdirSync(stagedDir)
		.filter(entry => !findName(PRESERVED_ENTRIES, entry))
		.flatMap(entry => entry === 'public' && isDirectory(path.join(stagedDir, entry))
			? fs.readdirSync(path.join(stagedDir, entry)).map(name => `${entry}/${name}`)
			: entry);
}

// `old` is the entry it replaces. If that is the user's own, it is kept under the name `kept` once the update succeeded.
function planEntry(name) {
	const folder = path.dirname(name);
	const found = exists(inServer(folder)) && findName(fs.readdirSync(inServer(folder)), path.basename(name));
	if (!found) return { name };

	const old = path.posix.join(folder, found);
	return findName(RELEASE_ENTRIES, name) ? { name, old } : { name, old, kept: `${old}.user-${Date.now()}` };
}

function swapToStaged(pending) {
	if (readSwap()?.finished) finishUpdate(readSwap());
	if (readSwap()) throw new Error(`an earlier update still has files in ${PREVIOUS_DIR}`);

	const entries = getReleaseEntries(pending.staged_dir).map(planEntry);
	const swap = { ...pending, backup_path: backupData(pending), entries };

	// Left behind by an older launcher, and may hold the user's own files
	if (exists(PREVIOUS_DIR)) fs.renameSync(PREVIOUS_DIR, `${PREVIOUS_DIR}-${Date.now()}`);
	fs.mkdirSync(inPrevious('public'), { recursive: true });
	saveSwap(swap);
	fs.mkdirSync(inServer('public'), { recursive: true });

	for (const { name, old } of entries) {
		const staged = path.join(pending.staged_dir, name);

		// Files are copied, so index.js and package.json can start the recovery at any moment
		if (old) (isDirectory(inServer(old)) ? movePath : copyPath)(inServer(old), inPrevious(old));
		(isDirectory(staged) || isDirectory(inServer(name)) ? movePath : copyPath)(staged, inServer(name));
	}

	swap.launched = true;
	saveSwap(swap);
	return swap;
}

// Exits when a step fails: a half-restored version must not run on the user's data, and the next start tries again
function undoUpdate(swap, reason) {
	process.stderr.write(`Update to ${swap.to_version} failed (${reason}), rolling back...\n`);

	const errors = [];
	const attempt = step => {
		try {
			step();
			return true;
		} catch (error) {
			errors.push(error.message);
			return false;
		}
	};
	const giveUp = () => {
		process.stderr.write(`The rollback is not complete: ${errors.join('; ')}\nAlwaysOnTV was not started. Solve the problem above and start it again to finish the rollback. Nothing is lost: the previous version is in ${PREVIOUS_DIR}, your data in ${swap.backup_path ?? DATA_DIR}.\n`);
		process.exit(1);
	};

	if (swap.entries) {
		// Not needed any more, and may be what filled the disk
		cleanup(STAGING_DIR);

		// Without the saved reason the next start would try the new version again, which must then still be whole
		const undo = { ...swap, reason };
		if (!attempt(() => saveSwap(undo))) giveUp();

		for (const { name, old, kept } of swap.entries) {
			attempt(() => {
				remove(partialOf(inServer(name)));
				if (!old) return remove(inServer(name));

				// Without a saved copy the original was never moved, or is back already
				const saved = [inPrevious(old), ...(kept ? [inServer(kept)] : [])].find(exists);
				if (saved) movePath(saved, inServer(old));
			});
		}

		if (swap.launched && swap.backup_path) {
			attempt(() => {
				if (exists(swap.backup_path)) restoreData(swap.backup_path);
				else process.stderr.write(`The data backup ${swap.backup_path} is gone, so data/ stays as it is.\n`);
				saveSwap({ ...undo, backup_path: null });
			});
		}
	}

	attempt(() => fs.writeFileSync(ROLLBACK_FILE, JSON.stringify({
		from_version: swap.from_version,
		to_version: swap.to_version,
		reason,
		at: new Date().toISOString(),
	}, null, 2)));

	if (!swap.entries) {
		// Nothing was replaced yet, so the installed version is whole
		for (const message of errors) process.stderr.write(`${message}\n`);
		cleanup(STAGING_DIR);
		cleanup(PENDING_FILE);
		return;
	}

	if (errors.length > 0) giveUp();
	cleanupUpdateArtifacts();
}

function cleanup(target) {
	try {
		remove(target);
		return true;
	} catch (error) {
		process.stderr.write(`Could not remove ${target}: ${error.message}\n`);
		return false;
	}
}

function cleanupUpdateArtifacts() {
	cleanup(STAGING_DIR);
	cleanup(PENDING_FILE);
	// The swap file goes first: a half-deleted .update-previous must never be restored
	if (cleanup(SWAP_FILE)) cleanup(PREVIOUS_DIR);
}

function finishUpdate(swap) {
	try {
		// From here on the next start must not try or undo this update again, only finish it
		saveSwap({ ...swap, finished: true });
	} catch (error) {
		process.stderr.write(`Could not mark the update as finished: ${error.message}\n`);
	}

	try {
		for (const { old, kept } of swap.entries) {
			if (!kept || !exists(inPrevious(old))) continue;
			if (!exists(inServer(kept))) movePath(inPrevious(old), inServer(kept));
			process.stdout.write(`This release has its own ${old}. Yours is now ${kept}.\n`);
		}
	} catch (error) {
		process.stderr.write(`Could not put your own files back, they stay in ${PREVIOUS_DIR} until the next start: ${error.message}\n`);
		return;
	}
	cleanupUpdateArtifacts();
}

function run(activeUpdate = null) {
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
				finishUpdate(activeUpdate);
				process.stdout.write(`AlwaysOnTV updated to ${activeUpdate.to_version}.\n`);
			}
		});
	}

	child.on('exit', (code, signal) => {
		clearTimeout(readyTimer);

		// Ctrl+C reaches the server directly, and its exit may arrive before our own signal. The number is Ctrl+C on Windows.
		// An update that was not ready yet is tried again at the next start.
		if (stopping || signal === 'SIGINT' || code === 0xC000013A) return process.exit(code ?? 1);

		if (activeUpdate && !ready) {
			undoUpdate(activeUpdate, `new version exited before ready (code=${code}, signal=${signal})`);
			return run();
		}

		if (code === RESTART_EXIT_CODE) {
			process.stdout.write('Restarting AlwaysOnTV...\n');
			return run();
		}

		if (code === APPLY_UPDATE_EXIT_CODE && fs.existsSync(PENDING_FILE)) {
			let pending = {};
			let applied = null;
			try {
				pending = JSON.parse(fs.readFileSync(PENDING_FILE, 'utf8'));
				process.stdout.write(`Applying AlwaysOnTV update ${pending.to_version}...\n`);
				applied = swapToStaged(pending);
			} catch (error) {
				const swap = readSwap();
				undoUpdate(swap && !swap.finished ? swap : pending, `applying it failed: ${error.message}`);
			}
			return run(applied);
		}

		process.exit(code ?? (signal ? 1 : 0));
	});
}

// Docker and systemd only signal the launcher, so pass it on
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => {
		stopping = true;
		child?.kill(signal);
	});
}

// Still there after a crash or power loss in the middle of an update
const interrupted = readSwap();
if (interrupted?.finished) {
	finishUpdate(interrupted);
	run();
} else if (interrupted?.launched && !interrupted.reason) {
	run(interrupted);
} else {
	if (interrupted) undoUpdate(interrupted, interrupted.reason ?? 'the update was interrupted');
	run();
}
