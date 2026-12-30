import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import Router from '@koa/router';

import pino from '#utils/Pino.js';

const API_DIR = fileURLToPath(new URL('.', import.meta.url));

export default async function setupRouters(app) {
	const files = await readdir(API_DIR);

	for (const file of files) {
		const pth = path.join(API_DIR, file);

		if (!(await stat(pth)).isDirectory()) continue;

		const { default: initRouter } = await import(`./${file}/index.js`);
		const { routes, allowedMethods } = await initRouter(Router);
		app.use(routes);
		app.use(allowedMethods);

		pino.info(`Loaded ${file} router`);
	}
}
