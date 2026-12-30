const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const zipPath = process.argv[2];
if (!zipPath || !fs.existsSync(zipPath)) {
	console.error('Usage: node scripts/build-release-manifest.js <path-to-release.zip> [min-auto-update-version]');
	process.exit(1);
}

const serverPkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'Server', 'package.json'), 'utf8'));
const minAutoUpdateVersion = process.argv[3] || '2.2.0';
const minNodeVersion = String(serverPkg.engines?.node || '26.3.0').replace(/^[^0-9]*/, '');

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');

const manifest = {
	version: serverPkg.version,
	asset: path.basename(zipPath),
	sha256,
	min_auto_update_version: minAutoUpdateVersion,
	min_node_version: minNodeVersion,
};

const outPath = path.join(path.dirname(zipPath), 'update-manifest.json');
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote ${outPath} (sha256: ${sha256})`);
