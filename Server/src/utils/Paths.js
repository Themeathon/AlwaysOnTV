import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = path.join(SERVER_DIR, 'data');

export const PATHS = {
	serverDir: SERVER_DIR,
	dataDir: DATA_DIR,
	db: path.join(DATA_DIR, 'data.db'),
	config: path.join(DATA_DIR, 'config.json'),
	queue: path.join(DATA_DIR, 'queue.json'),
	history: path.join(DATA_DIR, 'history.json'),
	cookies: path.join(DATA_DIR, 'cookies.txt'),
	thumbnailsDir: path.join(DATA_DIR, 'thumbnails'),
	publicDir: path.join(SERVER_DIR, 'public'),
	backupsDir: path.join(SERVER_DIR, 'backups'),
};

const LEGACY_FILES = [
	'data.db',
	'data.db-wal',
	'data.db-shm',
	'config.json',
	'queue.json',
	'history.json',
	'cookies.txt',
];

function moveIfNeeded (from, to) {
	if (!fs.existsSync(from) || fs.existsSync(to)) return false;

	fs.mkdirSync(path.dirname(to), { recursive: true });
	try {
		fs.renameSync(from, to);
	}
	catch {
		fs.copyFileSync(from, to);
		fs.rmSync(from, { force: true });
	}
	return true;
}

// Moves legacy root user files into data/ once so existing installs and manual copies upgrade seamlessly
export function ensureDataDir () {
	fs.mkdirSync(PATHS.dataDir, { recursive: true });
	fs.mkdirSync(PATHS.thumbnailsDir, { recursive: true });

	const migrated = [];

	for (const file of LEGACY_FILES) {
		if (moveIfNeeded(path.join(PATHS.serverDir, file), path.join(PATHS.dataDir, file))) {
			migrated.push(file);
		}
	}

	const legacyThumbnails = path.join(PATHS.publicDir, 'thumbnails');
	if (fs.existsSync(legacyThumbnails)) {
		let movedThumbs = 0;
		for (const entry of fs.readdirSync(legacyThumbnails)) {
			if (moveIfNeeded(path.join(legacyThumbnails, entry), path.join(PATHS.thumbnailsDir, entry))) {
				movedThumbs++;
			}
		}
		if (movedThumbs > 0) migrated.push(`thumbnails (${movedThumbs})`);
		if (fs.readdirSync(legacyThumbnails).length === 0) {
			fs.rmSync(legacyThumbnails, { recursive: true, force: true });
		}
	}

	return migrated;
}

// Run once on first import so Config, DB, queues and cookies always see migrated files
export const migratedLegacyItems = ensureDataDir();
