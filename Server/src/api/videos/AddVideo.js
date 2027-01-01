import Joi from 'joi';

import GameDatabase from '#db/GameDatabase.js';
import RandomPlaylistDatabase from '#db/RandomPlaylistDatabase.js';
import VideoDatabase from '#db/VideoDatabase.js';
import YTDL from '#utils/ytdl/index.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class AddVideo extends AbstractEndpoint {
	setup() {
		this.add(this.checkGame);
		this.add(this.addVideo);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				videoId: Joi.string().required(),
				gameId: Joi.string().required(),
				addToRandomPlaylist: Joi.bool().optional().default(false),
			}),
		});
	}

	async checkGame(ctx, next) {
		const { gameId } = ctx.request.body;

		const game = await GameDatabase.getByID(gameId);
		if (!game) {
			return super.error(ctx, `Couldn't find game with ID ${gameId}`);
		}

		return next();
	}

	async addVideo(ctx, next) {
		try {
			const { videoId, gameId, addToRandomPlaylist } = ctx.request.body;

			const data = await YTDL.getVideoInfo(videoId);

			const dbData = {
				id: data.videoDetails.videoId,
				title: data.videoDetails.title,
				gameId,
				thumbnail_url: data.videoDetails.thumbnails?.at(-1)?.url ?? '',
				length: data.videoDetails.lengthSeconds,
				source_type: data.videoDetails.sourceType || 'youtube',
				file_path: '',
				published_at: data.videoDetails.publishedAt,
				channel: data.videoDetails.channel,
			};

			if ((await VideoDatabase.getByID(dbData.id))) {
				return super.error(ctx, `Video with ID ${dbData.id} already exists`);
			}

			const video = await VideoDatabase.createVideo(dbData);

			let randomPlaylistData = {};
			if (addToRandomPlaylist) {
				randomPlaylistData = await RandomPlaylistDatabase.addVideos(dbData.id);
			}

			return super.success(ctx, next, {
				video,
				randomPlaylistData,
			});
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new AddVideo().middlewares();
