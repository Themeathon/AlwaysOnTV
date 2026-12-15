import { fork } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';

import { RESTART_EXIT_CODE } from './src/utils/Restart.js';

// Runs the server as a child, so an in-app update can restart it with the new packages
let child;

function run () {
	child = fork(new URL('./src/main.js', import.meta.url), process.argv.slice(2), { stdio: 'inherit' });

	child.on('exit', (code, signal) => {
		if (code === RESTART_EXIT_CODE) {
			process.stdout.write('Restarting AlwaysOnTV...\n');
			return run();
		}

		process.exit(code ?? (signal ? 1 : 0));
	});
}

// Docker and systemd only signal the launcher, so pass it on
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => child?.kill(signal));
}

run();
