import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import util from 'node:util';

import got from 'got';
import pino from '#utils/Pino.js';

const execFilePromise = util.promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_DIR = path.resolve(__dirname, '..', '..', '..', 'bin');
const MANAGED_PATH = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');

const LATEST_RELEASE_URL = 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest';

// Standalone builds that need no Python; keyed by `${process.platform}-${process.arch}`
const RELEASE_ASSETS = {
	'linux-x64': 'yt-dlp_linux',
	'linux-arm64': 'yt-dlp_linux_aarch64',
	'darwin-x64': 'yt-dlp_macos',
	'darwin-arm64': 'yt-dlp_macos',
	'win32-x64': 'yt-dlp.exe',
	'win32-arm64': 'yt-dlp_arm64.exe',
};

export default class YtDlpBinary {
	static updating = null;

	// A system install wins: the user keeps it current with their package manager.
	// The copy in Server/bin only exists on machines without one.
	static get systemPath () {
		const names = process.platform === 'win32' ? ['yt-dlp.exe', 'yt-dlp.cmd'] : ['yt-dlp'];

		for (const dir of (process.env.PATH || '').split(path.delimiter)) {
			for (const name of names) {
				const candidate = path.join(dir, name);
				if (dir && fs.existsSync(candidate)) return candidate;
			}
		}

		return null;
	}

	static get source () {
		if (this.systemPath) return 'system';
		if (fs.existsSync(MANAGED_PATH)) return 'managed';
		return 'missing';
	}

	static get path () {
		return this.systemPath ?? MANAGED_PATH;
	}

	static get supported () {
		return Boolean(RELEASE_ASSETS[`${process.platform}-${process.arch}`]);
	}

	static async version () {
		try {
			const { stdout } = await execFilePromise(this.path, ['--version'], { timeout: 15_000 });
			return stdout.trim();
		}
		catch {
			return null;
		}
	}

	static async info () {
		return {
			version: await this.version(),
			source: this.source,
			supported: this.supported,
			updating: Boolean(this.updating),
		};
	}

	// Installs the managed copy when no yt-dlp is found, or refreshes the managed copy. A system install is left alone.
	static async ensureLatest () {
		if (this.source === 'system') return { skipped: true, version: await this.version() };

		return { skipped: false, version: await this.update() };
	}

	static update () {
		this.updating ??= this.download().finally(() => this.updating = null);
		return this.updating;
	}

	static async download () {
		const assetName = RELEASE_ASSETS[`${process.platform}-${process.arch}`];
		if (!assetName) throw new Error(`No yt-dlp build for ${process.platform}-${process.arch}. Update yt-dlp with your package manager.`);

		const github = { headers: { 'accept': 'application/vnd.github+json', 'user-agent': 'AlwaysOnTV' }, timeout: { request: 15_000 } };
		const release = await got(LATEST_RELEASE_URL, github).json();

		const asset = release.assets.find(a => a.name === assetName);
		const sumsAsset = release.assets.find(a => a.name === 'SHA2-256SUMS');
		if (!asset || !sumsAsset) throw new Error(`yt-dlp ${release.tag_name} has no ${assetName} build`);

		const sums = await got(sumsAsset.browser_download_url, { timeout: { request: 15_000 } }).text();
		const expected = sums.split('\n').map(line => line.trim().split(/\s+/)).find(([, name]) => name === assetName)?.[0];
		if (!expected) throw new Error(`SHA2-256SUMS of yt-dlp ${release.tag_name} lists no ${assetName}`);

		pino.info(`[YtDlpBinary] Downloading yt-dlp ${release.tag_name} (${assetName})`);
		const binary = await got(asset.browser_download_url, { timeout: { request: 5 * 60_000 } }).buffer();

		const actual = createHash('sha256').update(binary).digest('hex');
		if (actual !== expected) throw new Error(`yt-dlp download failed the checksum check (expected ${expected}, got ${actual})`);

		fs.mkdirSync(BIN_DIR, { recursive: true });
		const tmpPath = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.download.exe' : 'yt-dlp.download');
		fs.writeFileSync(tmpPath, binary, { mode: 0o755 });

		try {
			await execFilePromise(tmpPath, ['--version'], { timeout: 60_000 });
		}
		catch (error) {
			fs.rmSync(tmpPath, { force: true });
			throw new Error(`The downloaded yt-dlp does not run on this machine: ${error.message}`, { cause: error });
		}

		fs.renameSync(tmpPath, MANAGED_PATH);

		const version = await this.version();
		pino.info(`[YtDlpBinary] yt-dlp ${version} installed to ${MANAGED_PATH}`);
		return version;
	}
}
