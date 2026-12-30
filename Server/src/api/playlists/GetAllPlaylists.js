import PlaylistDatabase from '#db/PlaylistDatabase.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class GetAllPlaylists extends AbstractEndpoint {
	setup() {
		this.add(this.getAllPlaylists);
	}

	async getAllPlaylists(ctx, next) {
		try {
			return super.success(ctx, next, await PlaylistDatabase.getAllPlaylists());
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new GetAllPlaylists().middlewares();
