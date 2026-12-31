import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';

import Joi from 'joi';

import VideoDatabase from '#db/VideoDatabase.js';
import pino from '#utils/Pino.js';
import DownloadManager from '#utils/ytdl/DownloadManager.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

const CONTENT_TYPES = {
	'.mp4': 'video/mp4',
	'.webm': 'video/webm',
	'.mkv': 'video/x-matroska',
	'.avi': 'video/x-msvideo',
	'.mov': 'video/quicktime',
};

// RFC 9110: undefined means the header is invalid or has several ranges, and the whole file is sent.
// A start past the end of the file means the range cannot be satisfied.
function parseRange(header, fileSize) {
	const [, first, last] = /^bytes=(\d*)-(\d*)$/i.exec(header) ?? [];
	if (!first && !last) return undefined;

	if (!first) return { start: Number(last) ? Math.max(fileSize - Number(last), 0) : fileSize, end: fileSize - 1 };
	if (last && Number(last) < Number(first)) return undefined;

	return { start: Number(first), end: last ? Math.min(Number(last), fileSize - 1) : fileSize - 1 };
}

class StreamLocalVideo extends AbstractEndpoint {
	setup() {
		this.add(this.streamVideo);
	}

	getSchema() {
		return Joi.object({
			params: Joi.object({
				// Becomes part of a file path, so no dots or slashes
				id: Joi.string().pattern(/^[\w-]+$/).required(),
			}),
		});
	}

	async streamVideo(ctx) {
		const videoId = ctx.params.id;
		let filePath = null;

		const video = await VideoDatabase.tryGet({ id: videoId, source_type: 'local' });

		if (video && video.file_path) {
			filePath = video.file_path;
		} else if (DownloadManager.isDownloaded(videoId)) {
			filePath = DownloadManager.getFilePath(videoId);
		}

		if (!filePath) {
			return super.error(ctx, 'Video file not found', 404);
		}

		try {
			const { size: fileSize } = await fs.promises.stat(filePath);
			// Ranges are only defined for GET
			const range = ctx.method === 'GET' ? parseRange(ctx.headers.range, fileSize) : undefined;

			ctx.set('Accept-Ranges', 'bytes');

			if (range && range.start >= fileSize) {
				ctx.status = 416;
				ctx.set('Content-Range', `bytes */${fileSize}`);
				return;
			}

			ctx.status = range ? 206 : 200;
			if (range) ctx.set('Content-Range', `bytes ${range.start}-${range.end}/${fileSize}`);
			ctx.set('Content-Length', range ? range.end - range.start + 1 : fileSize);
			ctx.set('Content-Type', CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream');

			if (ctx.method === 'HEAD') return;

			// The client left meanwhile: pipeline() would throw and leave the opened file behind
			if (ctx.res.destroyed) {
				ctx.respond = false;
				return;
			}

			// This catches client aborts cleanly, skipping the framework's default crash catcher
			pipeline(fs.createReadStream(filePath, range), ctx.res, err => {
				if (err && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
					pino.error(`[StreamLocalVideo] Pipeline error for ${filePath}: ${err.message}`);
				}
			});

			// Tell Koa we are explicitly bypassing manual ctx.body assignments to let pipeline handle it
			ctx.respond = false;
		} catch (error) {
			if (error.code === 'ENOENT') {
				return super.error(ctx, 'Video file not found on server', 404);
			}
			pino.error(`Error streaming file ${filePath}: ${error.message}`);
			return super.error(ctx, 'Error streaming video file', 500);
		}
	}
}

export default new StreamLocalVideo().middlewares();
