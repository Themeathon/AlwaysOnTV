const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');

const scriptPath = path.resolve(__dirname, '..', 'build-release-manifest.js');
const serverPkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'Server', 'package.json'), 'utf8'));

function withTempDir(fn) {
	const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-manifest-test-'));
	try {
		fn(tempDir);
	} finally {
		fs.rmSync(tempDir, { recursive: true, force: true });
	}
}

describe('scripts/build-release-manifest.js', () => {
	it('writes update-manifest.json with expected defaults and exact SHA-256', () => {
		withTempDir(tempDir => {
			const zipName = `AlwaysOnTV-v${serverPkg.version}.zip`;
			const zipPath = path.join(tempDir, zipName);
			const zipContents = Buffer.from('mock release archive payload');
			fs.writeFileSync(zipPath, zipContents);

			execFileSync(process.execPath, [scriptPath, zipPath], { stdio: 'pipe' });

			const manifestPath = path.join(tempDir, 'update-manifest.json');
			assert.equal(fs.existsSync(manifestPath), true);

			const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
			const expectedSha256 = crypto.createHash('sha256').update(zipContents).digest('hex');
			const expectedMinNodeVersion = String(serverPkg.engines.node).replace(/^[^0-9]*/, '');

			assert.equal(manifest.version, serverPkg.version);
			assert.equal(manifest.asset, zipName);
			assert.equal(manifest.sha256, expectedSha256);
			assert.equal(manifest.min_auto_update_version, '2.2.0');
			assert.equal(manifest.min_node_version, expectedMinNodeVersion);
			assert.doesNotMatch(manifest.min_node_version, /^[>=]/);
			assert.match(manifest.min_node_version, /^\d+\.\d+/);
		});
	});

	it('supports custom min_auto_update_version CLI argument', () => {
		withTempDir(tempDir => {
			const zipName = `AlwaysOnTV-v${serverPkg.version}.zip`;
			const zipPath = path.join(tempDir, zipName);
			const zipContents = Buffer.from('custom min version payload');
			fs.writeFileSync(zipPath, zipContents);

			execFileSync(process.execPath, [scriptPath, zipPath, '2.3.0'], { stdio: 'pipe' });

			const manifest = JSON.parse(fs.readFileSync(path.join(tempDir, 'update-manifest.json'), 'utf8'));
			const expectedSha256 = crypto.createHash('sha256').update(zipContents).digest('hex');

			assert.equal(manifest.version, serverPkg.version);
			assert.equal(manifest.asset, zipName);
			assert.equal(manifest.sha256, expectedSha256);
			assert.equal(manifest.min_auto_update_version, '2.3.0');
		});
	});

	it('exits non-zero when called without a zip path', () => {
		assert.throws(
			() => execFileSync(process.execPath, [scriptPath], { stdio: 'pipe' }),
			err => typeof err.status === 'number' && err.status !== 0,
		);
	});

	it('exits non-zero when called with a nonexistent zip path', () => {
		withTempDir(tempDir => {
			const missingPath = path.join(tempDir, 'missing.zip');
			assert.throws(
				() => execFileSync(process.execPath, [scriptPath, missingPath], { stdio: 'pipe' }),
				err => typeof err.status === 'number' && err.status !== 0,
			);
		});
	});
});
