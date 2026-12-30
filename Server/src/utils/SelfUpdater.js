import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { fileURLToPath } from 'node:url';
import util from 'node:util';

import pino from '#utils/Pino.js';
import { RESTART_EXIT_CODE } from '#utils/Restart.js';
import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

const execFilePromise = util.promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..', '..');
const ROOT_DIR = path.resolve(SERVER_DIR, '..');
const CLIENT_DIR = path.join(ROOT_DIR, 'Client');

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const NPM_TIMEOUT = 10 * 60_000;

// Verify Node's built-in sqlite and Knex load cleanly before restarting
const SMOKE_TEST = 'const Knex = (await import("knex")).default; const { default: NodeSqliteClient } = await import("./src/db/NodeSqliteClient.js"); const knex = Knex({ client: NodeSqliteClient, connection: { filename: ":memory:" }, useNullAsDefault: true }); try { await knex.raw("select 1"); } finally { await knex.destroy(); }';

function npm(args, cwd) {
	// Windows can only start npm.cmd through a shell; the arguments are fixed strings
	return execFilePromise(NPM, args, { cwd, timeout: NPM_TIMEOUT, maxBuffer: 1024 * 1024 * 20, shell: process.platform === 'win32' });
}

export default class SelfUpdater {
	static status = { running: false, step: null, error: null, notes: [], restarting: false };

	static start() {
		if (this.status.running || this.status.restarting) throw new Error('An update is already running');

		this.status = { running: true, step: null, error: null, notes: [], restarting: false };
		this.run().finally(() => this.status.running = false);
	}

	static setStep(step) {
		this.status.step = step;
		pino.info(`[SelfUpdater] ${step}`);
	}

	static async run() {
		const hasClient = fs.existsSync(path.join(CLIENT_DIR, 'package.json')) && fs.existsSync(path.join(ROOT_DIR, 'scripts', 'deploy-client.js'));
		const dirs = [SERVER_DIR, ...(hasClient ? [CLIENT_DIR] : [])];
		const lockfiles = new Map(dirs.map(dir => {
			const lockfile = path.join(dir, 'package-lock.json');
			return [dir, fs.existsSync(lockfile) ? fs.readFileSync(lockfile) : null];
		}));

		try {
			this.setStep('Updating server packages');
			await npm(['update', '--no-audit', '--no-fund'], SERVER_DIR);

			this.setStep('Checking server packages');
			await execFilePromise(process.execPath, ['--input-type=module', '-e', SMOKE_TEST], { cwd: SERVER_DIR, timeout: 60_000 });

			if (hasClient) {
				this.setStep('Updating web interface packages');
				await npm(['update', '--no-audit', '--no-fund'], CLIENT_DIR);

				this.setStep('Building web interface');
				await npm(['run', 'build'], CLIENT_DIR);
				await execFilePromise(process.execPath, [path.join(ROOT_DIR, 'scripts', 'deploy-client.js')], { cwd: ROOT_DIR, timeout: 60_000 });
			}
		} catch (error) {
			pino.error({ err: error }, `[SelfUpdater] ${this.status.step} failed, restoring the previous packages`);
			this.status.error = `${this.status.step} failed: ${error.stderr?.trim().split('\n').at(-1) || error.message}`;

			this.setStep('Restoring previous packages');
			for (const [dir, lockfile] of lockfiles) {
				if (!lockfile) continue;
				fs.writeFileSync(path.join(dir, 'package-lock.json'), lockfile);
				await npm(['ci', '--no-audit', '--no-fund'], dir).catch(err => pino.error({ err }, `[SelfUpdater] Restoring ${dir} failed`));
			}

			this.status.step = null;
			return;
		}

		this.setStep('Updating yt-dlp');
		try {
			const { skipped, version } = await YtDlpBinary.ensureLatest();
			if (skipped) this.status.notes.push(`yt-dlp ${version} is installed by your system. Update it with your package manager.`);
		} catch (error) {
			// Packages are already updated, so this is worth a note but not a rollback
			this.status.notes.push(`yt-dlp update failed: ${error.message}`);
		}

		this.setStep('Restarting');
		this.status.restarting = true;

		// Lets the web interface fetch the final status before the server goes away
		setTimeout(() => process.exit(RESTART_EXIT_CODE), 2000);
	}
}
