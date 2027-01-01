import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

// The app reads these on import, so this file must be imported before anything from src/
export const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-app-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { closeDatabase, initializeDatabase } = await import('../../src/db/index.js');
const { createApp } = await import('../../src/Koa.js');
const { default: HistoryQueue } = await import('../../src/queue/HistoryQueue.js');
const { default: RandomPlan } = await import('../../src/queue/RandomPlan.js');
const { default: VideoQueue } = await import('../../src/queue/VideoQueue.js');
const { default: Socket } = await import('../../src/Socket.js');

export const PASSWORD = 'AlwaysOnTV';

export async function startApp() {
	await initializeDatabase({ filename: path.join(tmpDir, 'app.db') });
	await HistoryQueue.ready;
	await VideoQueue.ready;
	await RandomPlan.ready;

	const server = (await createApp()).listen(0, '127.0.0.1');
	await new Promise(resolve => { server.once('listening', resolve); });
	Socket.setup(server);
	const baseUrl = `http://127.0.0.1:${server.address().port}`;

	return {
		baseUrl,

		// Sends JSON like the web interface does and returns the parsed body, with the HTTP status as `code`
		async api(method, route, body) {
			const res = await fetch(`${baseUrl}${route}`, {
				method,
				headers: {
					authorization: PASSWORD,
					...(body !== undefined && { 'content-type': 'application/json' }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			return { code: res.status, ...await res.json() };
		},

		async stop() {
			server.closeAllConnections();
			await Socket.close();
			await closeDatabase();
			fs.rmSync(tmpDir, { recursive: true, force: true });
		},
	};
}

// For tests that run a fakeCommand
export const NEEDS_SHELL = { skip: process.platform === 'win32' && 'Windows cannot run the shell scripts of fakeCommand' };

// Puts an executable shell script first in PATH, in place of the real tool
export function fakeCommand(name, script) {
	const binDir = path.join(tmpDir, 'bin');
	fs.mkdirSync(binDir, { recursive: true });
	fs.writeFileSync(path.join(binDir, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
	if (!process.env.PATH.startsWith(binDir)) process.env.PATH = `${binDir}${path.delimiter}${process.env.PATH}`;
}
