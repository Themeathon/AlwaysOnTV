const { execFileSync } = require('node:child_process');
const path = require('node:path');

const version = process.argv[2]?.replace(/^v/, '');

if (!/^\d+\.\d+\.\d+(-[a-z]+\.\d+)?$/.test(version ?? '')) {
	console.error('Usage: npm run set-version -- <major.minor.patch>[-beta.1]');
	process.exit(1);
}

// npm version also updates package-lock.json
for (const dir of ['.', 'Client', 'Server']) {
	execFileSync('npm', ['version', version, '--no-git-tag-version', '--allow-same-version'], {
		cwd: path.join(__dirname, '..', dir),
		stdio: 'inherit',
		shell: process.platform === 'win32',
	});
}

console.log(`\nVersion set to ${version}. Tag the release as v${version}.`);
if (version.includes('-')) console.log('Mark it as a pre-release on GitHub. Otherwise everyone gets it.');
