import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { setInterval } from 'node:timers';
import { URL } from 'node:url';

import got from 'got';

import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

const LATEST_RELEASE_URL = process.env.AOTV_UPDATE_URL || 'https://api.github.com/repos/Themeathon/AlwaysOnTV/releases/latest';
// GitHub leaves pre-releases out of "latest", but not out of the list
const ALL_RELEASES_URL = LATEST_RELEASE_URL.replace(/\/latest$/, '?per_page=30');
const CHECK_INTERVAL = 60 * 60 * 1000;

// Tolerates old tag styles like "v.2.0" and "v2.0" next to "v2.1.0"
function parseVersion(version) {
	const [core, ...preRelease] = String(version).replace(/^v\.?/i, '').split('+')[0].split('-');
	const parts = core.split('.');

	return { numbers: [0, 1, 2].map(i => Number.parseInt(parts[i], 10) || 0), preRelease: preRelease.join('-') };
}

export function compareVersions(a, b) {
	const pa = parseVersion(a);
	const pb = parseVersion(b);

	for (let i = 0; i < 3; i++) {
		if (pa.numbers[i] !== pb.numbers[i]) return pa.numbers[i] > pb.numbers[i] ? 1 : -1;
	}

	// 3.0.0-beta.2 < 3.0.0-beta.10 < 3.0.0-rc.1 < 3.0.0
	if (!pa.preRelease || !pb.preRelease) return Number(!pa.preRelease) - Number(!pb.preRelease);
	return Math.sign(pa.preRelease.localeCompare(pb.preRelease, 'en', { numeric: true }));
}

export function isNewerVersion(candidate, current) {
	return compareVersions(candidate, current) > 0;
}

export function detectInstallType(serverDir = PATHS.serverDir) {
	const parentDir = path.resolve(serverDir, '..');
	const isSource = fs.existsSync(path.join(parentDir, 'Client', 'package.json')) || fs.existsSync(path.join(parentDir, '.git'));
	return isSource ? 'source' : 'release';
}

export default class UpdateChecker {
	static currentVersion = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url))).version;
	static installType = detectInstallType();

	// { version, url, download_url, sha256, min_auto_update_version, min_node_version }
	static latestRelease = null;
	static lastETag = null;
	// Whether latestRelease was chosen with pre-releases
	static includesBeta = false;

	static start() {
		this.check();

		setInterval(() => this.check(), CHECK_INTERVAL).unref();
	}

	static async check() {
		if (!Config.updateCheckEnabled) return;

		if (this.includesBeta !== Config.updateCheckBeta) {
			this.includesBeta = Config.updateCheckBeta;
			this.latestRelease = null;
			this.lastETag = null;
		}

		try {
			const headers = {
				'accept': 'application/vnd.github+json',
				'user-agent': `AlwaysOnTV/${this.currentVersion}`,
			};
			const requestHeaders = this.lastETag
				? { ...headers, 'if-none-match': this.lastETag }
				: headers;

			const response = await got(this.includesBeta ? ALL_RELEASES_URL : LATEST_RELEASE_URL, {
				headers: requestHeaders,
				timeout: { request: 10_000 },
				retry: { limit: 0 },
				throwHttpErrors: false,
			});

			// 304 Not Modified: no new release, and does not count against GitHub's rate limit
			if (response.statusCode === 304) return;
			if (response.statusCode < 200 || response.statusCode >= 300) {
				throw new Error(`HTTP ${response.statusCode}`);
			}

			const body = JSON.parse(response.body);
			// The list is sorted by date, and a fix for an old version may be newer than the latest beta
			const release = this.includesBeta
				? body.filter(({ draft }) => !draft).sort((a, b) => compareVersions(b.tag_name, a.tag_name))[0]
				: body;

			const assets = Array.isArray(release.assets) ? release.assets : [];
			const manifestAsset = assets.find(a => a.name === 'update-manifest.json');
			let manifest = null;
			let etag = response.headers.etag ?? null;

			if (manifestAsset?.browser_download_url) {
				try {
					manifest = await got(manifestAsset.browser_download_url, {
						headers,
						timeout: { request: 10_000 },
						retry: { limit: 0 },
					}).json();
				} catch (error) {
					// Without an ETag the next check reads the release again instead of getting a 304
					etag = null;
					pino.warn(`Could not fetch update-manifest.json: ${error.message}`);
				}
			}

			const zipAsset = (manifest?.asset && assets.find(a => a.name === manifest.asset))
				|| assets.find(a => typeof a.name === 'string' && a.name.endsWith('.zip'));

			this.latestRelease = {
				version: release.tag_name,
				url: release.html_url,
				download_url: zipAsset?.browser_download_url ?? null,
				sha256: manifest?.sha256 ?? null,
				min_auto_update_version: manifest?.min_auto_update_version ?? null,
				min_node_version: manifest?.min_node_version ?? null,
			};
			this.lastETag = etag;

			if (this.updateAvailable) {
				pino.info(`A new AlwaysOnTV version is available: ${release.tag_name} (installed: v${this.currentVersion}). ${release.html_url}`);
			}
		} catch (error) {
			pino.warn(`Update check failed: ${error.message}`);
		}
	}

	static getAutoUpdateEligibility() {
		if (this.installType === 'source') {
			return { can_auto_update: false, reason: 'Installed from source — update with git pull && npm run setup.' };
		}
		if (!this.latestRelease || !isNewerVersion(this.latestRelease.version, this.currentVersion)) {
			return { can_auto_update: false, reason: 'Already on the latest version.' };
		}
		if (!this.latestRelease.download_url) {
			return { can_auto_update: false, reason: 'This release does not include a downloadable zip archive.' };
		}
		if (this.latestRelease.min_node_version && compareVersions(process.versions.node, this.latestRelease.min_node_version) < 0) {
			return { can_auto_update: false, reason: `Requires Node.js v${this.latestRelease.min_node_version} or newer (running v${process.versions.node}).` };
		}
		if (this.latestRelease.min_auto_update_version && compareVersions(this.currentVersion, this.latestRelease.min_auto_update_version) < 0) {
			return { can_auto_update: false, reason: `Direct auto-update requires v${this.latestRelease.min_auto_update_version} or newer — please update manually.` };
		}
		if (!this.latestRelease.sha256) {
			return { can_auto_update: false, reason: 'The checksum of this release could not be read, so the download cannot be verified. Try again later or update manually.' };
		}
		return { can_auto_update: true, reason: null };
	}

	static get updateAvailable() {
		return Boolean(
			Config.updateCheckEnabled &&
			this.latestRelease &&
			isNewerVersion(this.latestRelease.version, this.currentVersion) &&
			this.latestRelease.version !== Config.dismissedUpdateVersion,
		);
	}
}
