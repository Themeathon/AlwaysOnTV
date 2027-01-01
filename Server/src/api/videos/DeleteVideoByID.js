import Joi from 'joi';

import VideoDatabase from '#db/VideoDatabase.js';

import VideoQueue from '../../queue/VideoQueue.js';
import AbstractEndpoint from '../AbstractEndpoint.js';
import { deleteThumbnailFile } from './thumbnailFile.js';

class DeleteVideoByID extends AbstractEndpoint {
	setup() {
		this.add(this.checkVideo);
		this.add(this.deleteVideoByID);
	}

	getSchema() {
		return Joi.object({
			params: Joi.object({
				id: Joi.string().required(),
			}),
			body: Joi.object({
				force: Joi.bool().default(false),
			}),
		});
	}

	async checkVideo(ctx, next) {
		const videoId = ctx.params.id;

		const video = await VideoDatabase.getVideo(videoId);
		if (!video) {
			return super.error(ctx, `Couldn't find video with ID ${videoId}`);
		}

		ctx.videoId = videoId;
		ctx.video = video;

		return next();
	}

	async deleteVideoByID(ctx, next) {
		try {
			const videoId = ctx.videoId;
			const { force } = ctx.request.body;

			const status = await VideoDatabase.deleteVideo(videoId, force);
			if (status === true) {
				await VideoQueue.removeVideo(videoId);
				await deleteThumbnailFile(ctx.video.thumbnail_url);
				return super.success(ctx, next);
			}
			return super.error(ctx, `Failed to delete video with ID ${videoId}`);

		} catch (error) {
			if (error.message.includes('FOREIGN KEY constraint failed')) {
				return super.error(ctx, 'This video is still in a playlist or the random playlist. Remove it there first, or use "Force delete".');
			}
			return super.error(ctx, error);
		}
	}
}

export default new DeleteVideoByID().middlewares();
