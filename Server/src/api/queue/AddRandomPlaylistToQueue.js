import Joi from 'joi';

import PlaylistDatabase from '#db/PlaylistDatabase.js';

import VideoQueue from '../../queue/VideoQueue.js';
import AbstractEndpoint from '../AbstractEndpoint.js';

class AddRandomPlaylistToQueueMiddleware extends AbstractEndpoint {
	setup() {
		this.add(this.addRandomPlaylistToQueue);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				use_entire_random_playlist: Joi.boolean(),
				playlist_id: Joi.number().required(),
			}),
		});
	}

	async addRandomPlaylistToQueue(ctx, next) {
		try {
			const playlist = await fetchPlaylist(ctx.request.body);

			if (!playlist || !playlist.videos?.length) {
				return super.error(ctx, 'Playlist not found or contains no videos');
			}

			await VideoQueue.add(formatVideos(playlist));
			return super.success(ctx, next, 'Playlist videos added to queue');
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

async function fetchPlaylist({ use_entire_random_playlist, playlist_id }) {
	const id = use_entire_random_playlist
		? (await PlaylistDatabase.getShuffledIDs())[0]
		: playlist_id;

	return PlaylistDatabase.getPlaylistWithVideosAndGames(id);
}

export function formatVideos({ videos, videoInfo, gameInfo }) {
	return videos.map(video => {
		const info = videoInfo[video.id] || {};
		return {
			id: info.id,
			title: info.title || 'Unknown Title',
			thumbnail_url: info.thumbnail_url || '',
			length: info.length || 0,
			game: gameInfo[info.gameId] || { id: 'unknown', title: 'Unknown Game' },
			source_type: info.source_type,
		};
	});
}

export default new AddRandomPlaylistToQueueMiddleware().middlewares();
