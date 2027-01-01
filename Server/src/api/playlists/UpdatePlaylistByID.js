import Joi from 'joi';

import PlaylistDatabase from '#db/PlaylistDatabase.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class UpdatePlaylistByID extends AbstractEndpoint {
	setup() {
		this.add(this.checkPlaylist);
		this.add(this.updatePlaylistByID);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				title: Joi.string().required(),
			}),
		});
	}

	async checkPlaylist(ctx, next) {
		const playlistId = ctx.params.id;

		if (!(await PlaylistDatabase.getByID(playlistId))) {
			return super.error(ctx, `No playlist with ID ${playlistId} found`);
		}

		ctx.playlistId = playlistId;

		return next();
	}

	async updatePlaylistByID(ctx, next) {
		try {
			const title = ctx.request.body.title.trim();
			if (!title) return super.error(ctx, 'Playlist title is required');

			return super.success(ctx, next, await PlaylistDatabase.updatePlaylist(ctx.playlistId, title));
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new UpdatePlaylistByID().middlewares();
