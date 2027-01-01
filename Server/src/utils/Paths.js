import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..', '..');
const DATA_DIR = process.env.AOTV_DATA_DIR
	? path.resolve(process.env.AOTV_DATA_DIR)
	: path.join(SERVER_DIR, 'data');
const CACHE_DOWNLOADS_DIR = process.env.AOTV_CACHE_DIR
	? path.resolve(process.env.AOTV_CACHE_DIR)
	: path.join(SERVER_DIR, 'cache_downloads');

export function createPaths(serverDir, dataDir, cacheDownloadsDir = path.join(serverDir, 'cache_downloads')) {
	return {
		serverDir,
		dataDir,
		db: path.join(dataDir, 'data.db'),
		config: path.join(dataDir, 'config.json'),
		queue: path.join(dataDir, 'queue.json'),
		history: path.join(dataDir, 'history.json'),
		randomPlan: path.join(dataDir, 'random-plan.json'),
		cookies: path.join(dataDir, 'cookies.txt'),
		thumbnailsDir: path.join(dataDir, 'thumbnails'),
		streamInfoDir: path.join(dataDir, 'stream-info'),
		publicDir: path.join(serverDir, 'public'),
		backupsDir: path.join(serverDir, 'backups'),
		cacheDownloadsDir,
	};
}

export const PATHS = createPaths(SERVER_DIR, DATA_DIR, CACHE_DOWNLOADS_DIR);

const LEGACY_FILES = [
	'data.db',
	'data.db-wal',
	'data.db-shm',
	'config.json',
	'queue.json',
	'history.json',
	'cookies.txt',
];

function moveIfNeeded(from, to) {
	if (!fs.existsSync(from) || fs.existsSync(to)) return false;

	fs.mkdirSync(path.dirname(to), { recursive: true });
	try {
		fs.renameSync(from, to);
	} catch {
		fs.copyFileSync(from, to);
		fs.rmSync(from, { force: true });
	}
	return true;
}

// Moves legacy root user files into data/ once so existing installs and manual copies upgrade seamlessly
export function ensureDataDir(
	paths = PATHS,
	{ skipLegacyMigration = Boolean(process.env.AOTV_DATA_DIR) } = {},
) {
	fs.mkdirSync(paths.dataDir, { recursive: true });
	fs.mkdirSync(paths.thumbnailsDir, { recursive: true });

	if (skipLegacyMigration) return [];

	const migrated = [];

	for (const file of LEGACY_FILES) {
		if (moveIfNeeded(path.join(paths.serverDir, file), path.join(paths.dataDir, file))) {
			migrated.push(file);
		}
	}

	const legacyThumbnails = path.join(paths.publicDir, 'thumbnails');
	if (fs.existsSync(legacyThumbnails)) {
		let movedThumbs = 0;
		for (const entry of fs.readdirSync(legacyThumbnails)) {
			if (moveIfNeeded(path.join(legacyThumbnails, entry), path.join(paths.thumbnailsDir, entry))) {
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
