// @vitest-environment node
import http from 'node:http';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import { afterAll, beforeAll, expect, it } from 'vitest';

import config from '../vite.config.js';

// The server rejects requests from other websites by comparing these two
const isSameOrigin = ({ host, origin }) => origin === `http://${host}`;

let backend;
let vite;
let host;

beforeAll(async () => {
	backend = http.createServer((req, res) => res.end(JSON.stringify({ url: req.url, sameOrigin: isSameOrigin(req.headers) })));
	backend.on('upgrade', (req, socket) => socket.end(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nX-Url: ${req.url}\r\nX-Same-Origin: ${isSameOrigin(req.headers)}\r\n\r\n`));
	await new Promise(resolve => { backend.listen(0, '127.0.0.1', resolve); });

	// The real config, only sent to the stand-in instead of a server that may be running on 8085
	const target = `http://127.0.0.1:${backend.address().port}`;
	const proxy = Object.fromEntries(Object.entries(config.server.proxy).map(([path, options]) => {
		expect(options.target).toBe('http://localhost:8085');
		return [path, { ...options, target }];
	}));

	vite = await createServer({
		configFile: false,
		root: fileURLToPath(new URL('.', import.meta.url)),
		logLevel: 'silent',
		optimizeDeps: { noDiscovery: true },
		server: { proxy, host: '127.0.0.1', port: 0, hmr: false, watch: null },
	});
	await vite.listen();
	host = `127.0.0.1:${vite.httpServer.address().port}`;
});

afterAll(async () => {
	await vite?.close();
	backend.closeAllConnections();
	await new Promise(resolve => { backend.close(resolve); });
});

it.each(['/api/videos', '/auth', '/auth/connect/twitch', '/thumbnails/a.png', '/socket.io/?EIO=4&transport=polling'])('forwards %s as the same origin', async url => {
	const res = await fetch(`http://${host}${url}`, { method: 'POST', headers: { origin: `http://${host}` } });
	expect(await res.json()).toEqual({ url, sameOrigin: true });
});

it('forwards the websocket as the same origin', async () => {
	const url = '/socket.io/?EIO=4&transport=websocket';
	const headers = await new Promise((resolve, reject) => {
		const req = http.request(`http://${host}${url}`, {
			headers: {
				'connection': 'Upgrade', 'upgrade': 'websocket', 'origin': `http://${host}`,
				'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13',
			},
		});
		req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.headers); });
		req.on('response', res => reject(new Error(`HTTP ${res.statusCode}`)));
		req.on('error', reject);
		req.end();
	});
	expect(headers).toMatchObject({ 'x-url': url, 'x-same-origin': 'true' });
});
