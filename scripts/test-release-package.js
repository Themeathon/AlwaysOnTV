const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const REQUIRED_FILES = [
	'package.json',
	'index.js',
	'public/index.html',
	'src/db/NodeSqliteClient.js',
];
const EXCLUDED_PATHS = [
	'test',
	'eslint.config.js',
];

const VERIFICATION_SCRIPT = `
import assert from 'node:assert/strict';
import path from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';

import Knex from 'knex';

import GameDatabase from './src/db/GameDatabase.js';
import { closeDatabase, initializeDatabase } from './src/db/index.js';
import { CURRENT_SCHEMA_VERSION } from './src/db/migrations.js';
import NodeSqliteClient from './src/db/NodeSqliteClient.js';
import { createApp } from './src/Koa.js';

// 1. Verify Knex + NodeSqliteClient in-memory query
const smokeKnex = Knex({
	client: NodeSqliteClient,
	connection: { filename: ':memory:' },
	useNullAsDefault: true,
});
try {
	const rows = await smokeKnex.raw('select 1');
	assert.equal(Object.values(rows[0])[0], 1, 'Expected select 1 to return 1');
} finally {
	await smokeKnex.destroy();
}

// 2. Verify database initialization, migrations, and default games
const dbPath = path.join(process.env.AOTV_DATA_DIR, 'smoke.db');
await initializeDatabase({ filename: dbPath });
try {
	const games = await GameDatabase.getAllGames();
	assert.ok(Array.isArray(games) && games.length > 0, 'Expected default games to exist');
	const defaultGameId = GameDatabase.getDefaultGameID();
	assert.ok(games.some(game => game.id === defaultGameId), \`Expected default game \${defaultGameId} to exist\`);
} finally {
	await closeDatabase();
}

const verifyDb = new DatabaseSync(dbPath);
try {
	const row = verifyDb.prepare('PRAGMA user_version').get();
	assert.equal(Number(row?.user_version), CURRENT_SCHEMA_VERSION, 'Expected PRAGMA user_version to match CURRENT_SCHEMA_VERSION');
} finally {
	verifyDb.close();
}

// 3. Verify Koa app and all production API routers load cleanly with --omit=dev
const app = await createApp();
assert.equal(typeof app?.callback, 'function', 'Expected createApp() to return a Koa app instance');
`;

function extractZip(zipPath, destDir) {
	fs.mkdirSync(destDir, { recursive: true });
	if (process.platform === 'win32') {
		execFileSync('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'inherit', timeout: 120_000 });
	} else {
		execFileSync('unzip', ['-qo', zipPath, '-d', destDir], { stdio: 'inherit', timeout: 120_000 });
	}
}

function findUnpackedRoot(extractDir) {
	if (fs.existsSync(path.join(extractDir, 'package.json'))) return extractDir;

	const entries = fs.readdirSync(extractDir, { withFileTypes: true }).filter(entry => entry.isDirectory());
	if (entries.length === 1) {
		const nested = path.join(extractDir, entries[0].name);
		if (fs.existsSync(path.join(nested, 'package.json'))) return nested;
	}

	throw new Error('Release archive does not contain package.json');
}

// The launcher moves anything it does not know as shipped aside as the user's own, so its list has to be exact
function assertReleaseEntries(root) {
	const list = fs.readFileSync(path.join(root, 'index.js'), 'utf8').match(/RELEASE_ENTRIES = \[([^\]]*)\]/)[1];
	const known = [...list.matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
	const shipped = [
		'node_modules',
		...fs.readdirSync(root).filter(name => name !== 'public'),
		...fs.readdirSync(path.join(root, 'public')).map(name => `public/${name}`),
	].sort();
	if (known.join() !== shipped.join()) {
		throw new Error(`RELEASE_ENTRIES in Server/index.js does not match the archive.\nListed: ${known.join(', ')}\nShipped: ${shipped.join(', ')}`);
	}
}

function main() {
	const zipArg = process.argv[2];
	if (!zipArg) {
		console.error('Usage: node scripts/test-release-package.js <path-to-release.zip> [path-to-update-manifest.json]');
		process.exitCode = 1;
		return;
	}

	const zipPath = path.resolve(zipArg);
	const manifestPath = process.argv[3]
		? path.resolve(process.argv[3])
		: path.join(path.dirname(zipPath), 'update-manifest.json');

	if (!fs.existsSync(zipPath)) {
		throw new Error(`Release archive not found: ${zipPath}`);
	}
	if (!fs.existsSync(manifestPath)) {
		throw new Error(`Update manifest not found: ${manifestPath}`);
	}

	const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
	if (typeof manifest.sha256 !== 'string' || manifest.sha256.length === 0) {
		throw new Error(`Update manifest is missing a valid sha256 field: ${manifestPath}`);
	}

	const actualSha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
	if (actualSha256.toLowerCase() !== manifest.sha256.toLowerCase()) {
		throw new Error(`SHA-256 mismatch for ${zipPath}: expected ${manifest.sha256}, got ${actualSha256}`);
	}

	const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-pkg-smoke-'));
	try {
		const extractDir = path.join(tempRoot, 'unpacked');
		const tempDataDir = path.join(tempRoot, 'data');
		const tempCacheDir = path.join(tempRoot, 'cache');
		fs.mkdirSync(tempDataDir, { recursive: true });
		fs.mkdirSync(tempCacheDir, { recursive: true });

		extractZip(zipPath, extractDir);
		const unpackedRoot = findUnpackedRoot(extractDir);

		for (const relPath of REQUIRED_FILES) {
			if (!fs.existsSync(path.join(unpackedRoot, relPath))) {
				throw new Error(`Required file missing from release archive: ${relPath}`);
			}
		}

		for (const relPath of EXCLUDED_PATHS) {
			if (fs.existsSync(path.join(unpackedRoot, relPath))) {
				throw new Error(`Excluded path was unexpectedly packaged in release archive: ${relPath}`);
			}
		}

		assertReleaseEntries(unpackedRoot);

		execFileSync(NPM, ['ci', '--omit=dev', '--no-audit', '--no-fund'], {
			cwd: unpackedRoot,
			stdio: 'inherit',
			timeout: 10 * 60_000,
			shell: process.platform === 'win32',
		});

		execFileSync(process.execPath, ['--input-type=module', '-e', VERIFICATION_SCRIPT], {
			cwd: unpackedRoot,
			stdio: 'inherit',
			timeout: 60_000,
			env: {
				...process.env,
				NODE_ENV: 'test',
				AOTV_DATA_DIR: tempDataDir,
				AOTV_CACHE_DIR: tempCacheDir,
				AOTV_LOG_SILENT: '1',
				AOTV_DISABLE_CONFIG_WATCHER: '1',
			},
		});

		console.log(`Release package smoke test passed for ${path.basename(zipPath)} (version ${manifest.version})`);
	} finally {
		fs.rmSync(tempRoot, { recursive: true, force: true });
	}
}

try {
	main();
} catch (error) {
	console.error(`Release package smoke test failed: ${error.message}`);
	process.exitCode = 1;
}
