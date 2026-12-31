import { Buffer } from 'node:buffer';
import fs from 'node:fs/promises';
import path from 'node:path';

import Joi from 'joi';

import VideoDatabase from '#db/VideoDatabase.js';
import { PATHS } from '#utils/Paths.js';

import { readBody } from '../../bodyParser.js';
import AbstractEndpoint from '../AbstractEndpoint.js';
import { deleteThumbnailFile } from './thumbnailFile.js';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

class UploadThumbnail extends AbstractEndpoint {
	setup() {
		this.add(this.checkVideo);
		this.add(this.uploadThumbnail);
	}

	getSchema() {
		return Joi.object({
			params: Joi.object({
				id: Joi.string().required(),
			}),
		});
	}

	async checkVideo(ctx, next) {
		const videoId = ctx.params.id;
		const video = await VideoDatabase.getByID(videoId);

		if (!video) {
			return super.error(ctx, `Couldn't find video with ID ${videoId}`);
		}
		ctx.videoId = videoId;
		ctx.video = video;
		return next();
	}

	async uploadThumbnail(ctx, next) {
		const body = await readBody(ctx, MAX_UPLOAD_BYTES);

		try {
			const form = await new Response(body, { headers: { 'content-type': ctx.get('content-type') } }).formData().catch(() => null);
			const file = form?.get('thumbnail');
			if (!file?.name) {
				return super.error(ctx, 'No thumbnail file uploaded');
			}

			const ext = path.extname(file.name).toLowerCase();
			const allowedExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];

			if (!allowedExtensions.includes(ext)) {
				return super.error(ctx, 'Invalid file type. Only images are allowed.');
			}

			const fileName = `${ctx.videoId}${ext}`;
			const publicPath = `/thumbnails/${fileName}`;
			const targetPath = path.join(PATHS.thumbnailsDir, fileName);

			await fs.mkdir(path.dirname(targetPath), { recursive: true });

			await fs.writeFile(targetPath, Buffer.from(await file.arrayBuffer()));

			await VideoDatabase.updateVideo(ctx.videoId, {
				thumbnail_url: publicPath,
			});

			// Another file extension leaves the old picture behind
			if (ctx.video.thumbnail_url !== publicPath) await deleteThumbnailFile(ctx.video.thumbnail_url);

			return super.success(ctx, next, {
				thumbnail_url: publicPath,
			});
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new UploadThumbnail().middlewares();
