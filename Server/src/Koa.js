import { readFile } from 'node:fs/promises';
import path from 'node:path';

import etag from '@koa/etag';
import Koa from 'koa';
import conditional from 'koa-conditional-get';
import mount from 'koa-mount';
import serve from 'koa-static';

import { ServerConfig } from '#utils/Config.js';
import { isCrossOrigin } from '#utils/CrossOrigin.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

import setupRouters from './api/index.js';
import bodyParser from './bodyParser.js';
import Socket from './Socket.js';

async function setupKoa() {
	const app = new Koa();

	// Error handling
	app.use(async (ctx, next) => {
		try {
			await next();
		} catch (err) {
			ctx.app.emit('error', err, ctx);
			ctx.status = err.status || err.statusCode || 500;
			ctx.body = {
				status: 'error',
				message: err.message || 'Internal Server Error',
			};
		}
	});

	app.on('error', err => {
		if (err.code === 'ECONNRESET' || err.code === 'ECONNABORTED' || err.code === 'EPIPE') {
			// Client disconnected mid-response; harmless and expected.
			return;
		}

		pino.error('Koa Error Handler');
		pino.error(err);
	});

	// Without a password nothing else stops other websites from controlling the app
	app.use(async (ctx, next) => {
		if (!['GET', 'HEAD', 'OPTIONS'].includes(ctx.method) && isCrossOrigin(ctx.req)) {
			ctx.throw(403, 'Requests from other websites are not allowed');
		}

		return next();
	});
	app.use(bodyParser);
	app.use(conditional());
	app.use(etag());

	app.use(mount('/thumbnails', serve(PATHS.thumbnailsDir)));
	app.use(mount(serve(PATHS.publicDir)));
	app.use(async (ctx, next) => {
		const requestUrl = ctx.request.url;

		// Check if the request URL does not contain a period or does not end with a file extension
		if (
			requestUrl.includes('.') ||
			path.extname(requestUrl) ||
			requestUrl.startsWith('/api') ||
			requestUrl.startsWith('/auth')
		) {
			return next();
		}

		ctx.set('Content-Type', 'text/html');
		ctx.body = await readFile(path.join(PATHS.publicDir, 'index.html'), 'utf-8');
	});

	app.proxy = true;

	return app;
}

export async function createApp() {
	const app = await setupKoa();

	await setupRouters(app);

	return app;
}

export default async function start() {
	const app = await createApp();

	const port = ServerConfig.port;

	const server = app.listen(port, () => {
		pino.info(`Koa server listening on localhost:${port}`);
	});

	Socket.setup(server);

	return { app, server };
}
