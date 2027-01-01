import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pipeline } from 'node:stream/promises';
import { setTimeout } from 'node:timers';
import util from 'node:util';

import got from 'got';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';
import { APPLY_UPDATE_EXIT_CODE } from '#utils/Restart.js';
import UpdateChecker from '#utils/UpdateChecker.js';

const execFilePromise = util.promisify(execFile);

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const NPM_TIMEOUT = 10 * 60_000;
const STAGING_DIR = path.join(PATHS.serverDir, '.update-staging');
const PENDING_FILE = path.join(PATHS.serverDir, '.pending-update.json');
const ROLLBACK_FILE = path.join(PATHS.serverDir, '.update-rollback.json');

const SMOKE_TEST = 'const Knex = (await import("knex")).default; const { default: NodeSqliteClient } = await import("./src/db/NodeSqliteClient.js"); const knex = Knex({ client: NodeSqliteClient, connection: { filename: ":memory:" }, useNullAsDefault: true }); try { await knex.raw("select 1"); } finally { await knex.destroy(); }';

function npm(args, cwd) {
	return execFilePromise(NPM, args, { cwd, timeout: NPM_TIMEOUT, maxBuffer: 1024 * 1024 * 20, shell: process.platform === 'win32' });
}

async function extractZip(zipPath, destDir) {
	fs.mkdirSync(destDir, { recursive: true });
	if (process.platform === 'win32') {
		await execFilePromise('tar', ['-xf', zipPath, '-C', destDir], { timeout: 120_000 });
	} else {
		await execFilePromise('unzip', ['-qo', zipPath, '-d', destDir], { timeout: 120_000 });
	}
}

function findUnpackedRoot(extractDir) {
	if (fs.existsSync(path.join(extractDir, 'package.json'))) return extractDir;

	const entries = fs.readdirSync(extractDir, { withFileTypes: true }).filter(e => e.isDirectory());
	if (entries.length === 1) {
		const nested = path.join(extractDir, entries[0].name);
		if (fs.existsSync(path.join(nested, 'package.json'))) return nested;
	}
	throw new Error('Release archive does not contain package.json');
}

function readRollbackNotice() {
	if (!fs.existsSync(ROLLBACK_FILE)) return null;
	try {
		return JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
	} catch {
		return null;
	}
}

// The copy of the data that index.js made right before it installed the running version
export function findBackup(version, backupsDir = PATHS.backupsDir) {
	if (!fs.existsSync(backupsDir)) return null;

	const [backup] = fs.readdirSync(backupsDir)
		// Versions up to 3.0.0-beta.1 left out where the update came from
		.map(name => name.match(/^pre-v?(.+?)(?:-from-(.+))?-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z)$/))
		.filter(match => match?.[1] === version)
		.sort((a, b) => b[3].localeCompare(a[3]));
	return backup ? { path: path.join(backupsDir, backup[0]), from_version: backup[2] ?? null } : null;
}

export default class ReleaseUpdater {
	static status = {
		running: false,
		step: null,
		error: null,
		target_version: null,
		restarting: false,
		last_rollback: readRollbackNotice(),
		last_backup: findBackup(UpdateChecker.currentVersion),
	};

	static start() {
		if (this.status.running || this.status.restarting) {
			throw new Error('A release update is already running');
		}

		const eligibility = UpdateChecker.getAutoUpdateEligibility();
		if (!eligibility.can_auto_update) {
			throw new Error(eligibility.reason || 'Auto-update is not available');
		}

		const release = UpdateChecker.latestRelease;
		this.status = {
			running: true,
			step: 'Starting update',
			error: null,
			target_version: release.version,
			restarting: false,
			last_rollback: null,
			last_backup: this.status.last_backup,
		};
		fs.rmSync(ROLLBACK_FILE, { force: true });

		this.run(release).finally(() => {
			this.status.running = false;
		});
	}

	static setStep(step) {
		this.status.step = step;
		pino.info(`[ReleaseUpdater] ${step}`);
	}

	static async run(release) {
		const zipPath = path.join(STAGING_DIR, 'release.zip');
		const extractDir = path.join(STAGING_DIR, 'unpacked');

		try {
			fs.rmSync(STAGING_DIR, { recursive: true, force: true });
			fs.mkdirSync(STAGING_DIR, { recursive: true });

			this.setStep(`Downloading ${release.version}`);
			const stream = got.stream(release.download_url, {
				headers: { 'user-agent': `AlwaysOnTV/${UpdateChecker.currentVersion}` },
				timeout: { request: 5 * 60_000 },
			});
			await pipeline(stream, fs.createWriteStream(zipPath));

			this.setStep('Verifying checksum');
			const actual = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');
			if (actual !== release.sha256?.toLowerCase()) {
				throw new Error('Downloaded archive checksum mismatch');
			}

			this.setStep('Extracting release');
			await extractZip(zipPath, extractDir);
			const stagedRoot = findUnpackedRoot(extractDir);

			if (!fs.existsSync(path.join(stagedRoot, 'node_modules'))) {
				this.setStep('Installing dependencies');
				const hasLock = fs.existsSync(path.join(stagedRoot, 'package-lock.json'));
				await npm([hasLock ? 'ci' : 'install', '--omit=dev', '--no-audit', '--no-fund'], stagedRoot);
			}

			this.setStep('Verifying new release');
			await execFilePromise(process.execPath, ['--input-type=module', '-e', SMOKE_TEST], { cwd: stagedRoot, timeout: 60_000 });

			fs.writeFileSync(PENDING_FILE, JSON.stringify({
				from_version: UpdateChecker.currentVersion,
				to_version: release.version,
				staged_dir: stagedRoot,
			}, null, 2));

			this.setStep('Applying update and restarting');
			this.status.restarting = true;

			setTimeout(() => process.exit(APPLY_UPDATE_EXIT_CODE), 2000);
		} catch (error) {
			pino.error({ err: error }, `[ReleaseUpdater] ${this.status.step} failed`);
			this.status.error = `${this.status.step} failed: ${error.stderr?.trim().split('\n').at(-1) || error.message}`;
			this.status.step = null;
			fs.rmSync(STAGING_DIR, { recursive: true, force: true });
			fs.rmSync(PENDING_FILE, { force: true });
		}
	}
}
