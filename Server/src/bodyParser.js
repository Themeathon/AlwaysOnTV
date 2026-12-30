import { Buffer } from 'node:buffer';
import { URLSearchParams } from 'node:url';

const JSON_LIMIT = 3 * 1024 * 1024;

export async function readBody(ctx, limit) {
	if (ctx.request.length > limit) ctx.throw(413, 'Request body too large');

	const chunks = [];
	let size = 0;
	// Keeps the connection open on an early exit, so the client still gets the 413
	for await (const chunk of ctx.req.iterator({ destroyOnReturn: false })) {
		size += chunk.length;
		if (size > limit) ctx.throw(413, 'Request body too large');
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

// Sets ctx.request.body for JSON and URL-encoded forms. Uploads are read by the endpoint that expects them.
export default async function bodyParser(ctx, next) {
	ctx.request.body = {};

	if (ctx.is('json')) {
		const text = (await readBody(ctx, JSON_LIMIT)).toString();
		if (text) {
			try {
				ctx.request.body = JSON.parse(text);
			} catch {
				ctx.throw(400, 'Request body is not valid JSON');
			}
			if (ctx.request.body === null || typeof ctx.request.body !== 'object') ctx.throw(400, 'Request body must be a JSON object');
		}
	} else if (ctx.is('urlencoded')) {
		ctx.request.body = Object.fromEntries(new URLSearchParams((await readBody(ctx, JSON_LIMIT)).toString()));
	}

	return next();
}
