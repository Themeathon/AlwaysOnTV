import { pipeline } from 'node:stream';

import got from 'got';
import Joi from 'joi';

import pino from '#utils/Pino.js';
import { withCookies } from '#utils/ytdl/Cookies.js';
import YTDL from '#utils/ytdl/index.js';
import SegmentCache from '#utils/ytdl/SegmentCache.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

const FORWARDED_HEADERS = ['content-type', 'content-length', 'content-range', 'accept-ranges'];

class GetProxiedStreamType extends AbstractEndpoint {
	setup() {
		this.add(this.proxyStream);
	}

	getSchema() {
		return Joi.object({
			params: Joi.object({
				videoId: Joi.string().pattern(/^[\w-]{11}$/).required(),
				formatId: Joi.string().pattern(/^[\w-]+$/).required(),
			}),
		});
	}

	async openUpstream(videoId, formatId, range, force) {
		const format = await YTDL.getStreamFormat(videoId, formatId, force);
		if (!format) return null;

		const headers = withCookies({ ...format.http_headers }, format.url);
		if (range) headers.range = range;

		const stream = got.stream(format.url, {
			headers,
			decompress: false,
			throwHttpErrors: false,
		});

		const response = await new Promise((resolve, reject) => {
			stream.once('response', resolve);
			stream.once('error', reject);
		});

		return { stream, response };
	}

	async proxyStream(ctx) {
		const { videoId, formatId } = ctx.params;
		const { range } = ctx.headers;

		const cached = SegmentCache.get(videoId, formatId, range);
		if (cached) {
			// Written directly, so no time goes into an ETag nobody asks for
			ctx.status = 206;
			ctx.set(cached.headers);
			ctx.respond = false;
			ctx.res.end(cached.body);
			return;
		}

		try {
			let upstream = await this.openUpstream(videoId, formatId, range, false);

			if (upstream && [403, 410].includes(upstream.response.statusCode)) {
				upstream.stream.destroy();
				upstream = await this.openUpstream(videoId, formatId, range, true);
			}

			if (!upstream) {
				return super.error(ctx, `Format ${formatId} not available for ${videoId}`, 404);
			}

			const { stream, response } = upstream;

			// The client left meanwhile: pipeline() would throw and leave the upstream request running
			if (ctx.res.destroyed) {
				stream.destroy();
				ctx.respond = false;
				return;
			}

			if (response.statusCode >= 400) {
				stream.destroy();
				pino.warn(`[GetProxiedStreamType] Upstream returned ${response.statusCode} for ${videoId}/${formatId} (range ${range ?? 'none'})`);
				return super.error(ctx, `Upstream returned ${response.statusCode}`, 502);
			}

			ctx.status = response.statusCode;
			for (const header of FORWARDED_HEADERS) {
				if (response.headers[header]) ctx.set(header, response.headers[header]);
			}

			ctx.respond = false;
			ctx.res.flushHeaders();

			pipeline(stream, ctx.res, error => {
				if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
					pino.error(`[GetProxiedStreamType] Pipeline error for ${videoId}/${formatId}: ${error.message}`);
				}
			});
		} catch (error) {
			pino.error({ err: error }, `[GetProxiedStreamType] Failed to proxy ${videoId}/${formatId}`);
			if (ctx.respond !== false) {
				return super.error(ctx, 'Error proxying stream', 502);
			}
		}
	}
}

export default new GetProxiedStreamType().middlewares();
