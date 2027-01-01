import GameDatabase from '#db/GameDatabase.js';
import pino from '#utils/Pino.js';

import AbstractDatabase from './AbstractDatabase.js';

class PlaylistDatabase extends AbstractDatabase {
	constructor() {
		super('playlists');
	}

	async createTable() {
		super.createTable();

		if (await this.doesTableExist()) return;

		await this.knex.schema.createTable(this.table_name, table => {
			table.increments('id').notNullable().comment('Incremental Playlist ID');

			table.timestamp('created_at').notNullable().defaultTo(this.knex.fn.now()).comment('Playlist Creation Date');

			table.string('title').notNullable().defaultTo(null).comment('Playlist Title');

			table.string('youtube_playlist_id').unique().nullable().defaultTo(null).comment('YouTube Playlist ID');
		});
	}

	async getAllPlaylists() {
		const playlists = await this.getKnex()
			.select('playlists.id', 'playlists.title')
			.leftJoin('playlist_videos', 'playlists.id', 'playlist_videos.playlistId')
			.leftJoin('videos', 'playlist_videos.videoId', 'videos.id')
			.groupBy('playlists.id')
			.orderBy('playlists.id')
			.count('playlist_videos.videoId as videoCount')
			.sum('videos.length as playlistLength')
			.orderBy('playlist_videos.index')
			.select('videos.thumbnail_url');

		return playlists;
	}

	// Playlists that contain videos, in random order
	async getShuffledIDs() {
		return this.knex('playlist_videos').groupBy('playlistId').orderByRaw('RANDOM()').pluck('playlistId');
	}

	// The videos of every playlist, in playing order
	async getAllLengths() {
		return this.knex('playlist_videos').join('videos', 'playlist_videos.videoId', 'videos.id')
			.orderBy('playlist_videos.index').select('playlist_videos.playlistId', 'videos.id', 'videos.length');
	}

	async getByTitle(title) {
		return await this.getKnex()
			.select('*')
			.whereRaw('LOWER(title) = LOWER(?)', title)
			.first();
	}

	async getByYouTubePlaylistID(youtubePlaylistId) {
		if (!youtubePlaylistId) return undefined;

		return this.tryGet({ youtube_playlist_id: youtubePlaylistId });
	}

	/**
	 *
	 * @param {*} title
	 * The playlist title
	 * @param {*} youTubePlaylist
	 * A ytpl playlist object
	 * @param {*} addNewToRandomPlaylist
	 * Whether to add videos that aren't in the database yet to the random playlist
	 * @param {*} gameId
	 * The game ID for the newly created games - "Always On" by default
	 * @returns
	 */
	async createPlaylist(
		title,
		youTubePlaylist = false,
		addNewToRandomPlaylist = true,
		gameId = GameDatabase.getDefaultGameID(),
	) {
		if (!title && !youTubePlaylist) return false;

		if (youTubePlaylist) {
			try {
				const playlist = youTubePlaylist;
				const youtubePlaylistId = playlist.id || null;
				let playlistId;
				let updated = false;
				let addedVideosCount = 0;

				await this.knex.transaction(async trx => {
					const existingPlaylist = youtubePlaylistId
						? await trx(this.table_name).where({ youtube_playlist_id: youtubePlaylistId }).first()
						: null;

					let existingPlaylistVideoIds = null;
					let index = 0;

					if (existingPlaylist) {
						playlistId = existingPlaylist.id;
						updated = true;

						const existingRows = await trx('playlist_videos')
							.select('videoId', 'index')
							.where({ playlistId });

						existingPlaylistVideoIds = new Set(existingRows.map(row => row.videoId));
						index = existingRows.reduce((max, row) => Math.max(max, row.index), 0);
					} else {
						const playlistTitle = title?.trim() || playlist.title;
						const [insertedId] = await trx(this.table_name)
							.insert({
								title: playlistTitle,
								youtube_playlist_id: youtubePlaylistId,
							});
						playlistId = insertedId;
					}

					// Iterate over the videos we want to add
					for (const video of playlist.videos) {
						// Fetch the video to see if we already have it in the database
						const dbVideo = await trx('videos')
							.select('id', 'length')
							.where('id', video.id)
							.first();

						const videoLength = Number.isFinite(video.length) ? Math.max(0, Math.floor(video.length)) : 0;

						// If we don't have it in the database, add it
						if (!dbVideo) {
							await trx('videos')
								.insert({
									id: video.id,
									title: video.title,
									thumbnail_url: video.thumbnail_url,
									length: videoLength,
									gameId,
									source_type: video.source_type,
									file_path: '',
								});

							// If new videos that aren't yet in the database should be added to the random playlist
							if (addNewToRandomPlaylist) {
								await trx('random_playlist')
									.insert({ videoId: video.id })
									.onConflict('videoId')
									.ignore();
							}
						} else if (!dbVideo.length && videoLength) {
							// v1.1.0 update patch, will be removed in a newer version. Maybe v1.2.0
							await trx('videos')
								.where({ id: video.id })
								.update({ length: videoLength });
						}

						// When updating an existing playlist, only append videos not already in it
						if (existingPlaylistVideoIds) {
							if (existingPlaylistVideoIds.has(video.id)) continue;
							existingPlaylistVideoIds.add(video.id);
						}

						index++;

						// Insert the video in the playlist videos table
						await trx('playlist_videos')
							.insert({
								playlistId,
								index,
								videoId: video.id,
							});

						addedVideosCount++;
					}
				});

				const playlistRecord = await super.getByID(playlistId);
				return {
					...playlistRecord,
					updated,
					addedVideosCount,
				};
			} catch (error) {
				pino.error('Error in PlaylistDatabase.createPlaylist');
				pino.error(error);
				throw error;
			}
		} else {
			const playlistId = await this.insert({
				title: title.trim(),
			});

			return super.getByID(playlistId);
		}
	}

	async updatePlaylist(id, title) {
		if (!id || !title) return false;

		const playlist = await super.getByID(id);
		if (!playlist) {
			return false;
		}

		await this.update({
			id,
		}, {
			title,
		});

		return super.getByID(id);
	}

	async deletePlaylist(id, force = false) {
		if (!id) return false;

		const playlist = await super.getByID(id);
		if (!playlist) {
			return false;
		}

		if (force) {
			try {
				await this.knex.transaction(async trx => {
					await trx('playlist_videos')
						.where('playlistId', id)
						.del();

					await trx(this.table_name)
						.where({ id })
						.del();
				});

				return true;
			} catch (error) {
				pino.error('Error in PlaylistDatabase.deletePlaylist');
				pino.error(error);
				throw error;
			}
		}

		return this.delete({
			id,
		});
	}

	async getPlaylistWithVideosAndGames(id) {
		if (!id) return false;

		const result = await this.knex
			.select(
				'playlists.id as id',
				'playlists.created_at as created_at',
				'playlists.title as title',
				'videos.id as videos:id',
				'videos.title as videos:title',
				'videos.thumbnail_url as videos:thumbnail_url',
				'videos.gameId as videos:gameId',
				'videos.length as videos:length',
				'videos.source_type as videos:source_type',
				'videos.recorded_at as videos:recorded_at',
				'playlist_videos.index as videos:index',
				'games.id as games:id',
				'games.title as games:title',
			)
			.from('playlists')
			.where('playlists.id', id)
			.leftJoin('playlist_videos', 'playlists.id', 'playlist_videos.playlistId')
			.leftJoin('videos', 'playlist_videos.videoId', 'videos.id')
			.leftJoin('games', 'videos.gameId', 'games.id')
			.orderBy('playlist_videos.index', 'asc');

		if (result.length === 0) {
			return false;
		}

		const playlistData = {
			id: result[0].id,
			created_at: result[0].created_at,
			title: result[0].title,
			thumbnail_url: null,
			videos: [],
			videoInfo: {},
			gameInfo: {},
		};

		for (const row of result) {
			if (!row['videos:id']) continue;

			// --- Video order in the playlist

			const video = {
				id: row['videos:id'],
				index: row['videos:index'],
			};

			playlistData.videos.push(video);

			// --- Video info

			const videoInfo = {
				id: row['videos:id'],
				title: row['videos:title'],
				thumbnail_url: row['videos:thumbnail_url'],
				length: row['videos:length'],
				gameId: row['videos:gameId'],
				source_type: row['videos:source_type'],
				recorded_at: row['videos:recorded_at'],
			};

			if (!playlistData.thumbnail_url) {
				playlistData.thumbnail_url = videoInfo.thumbnail_url;
			}

			if (!playlistData.videoInfo[videoInfo.id]) {
				playlistData.videoInfo[videoInfo.id] = videoInfo;
			}

			// --- Game info

			const gameInfo = {
				id: row['games:id'],
				title: row['games:title'],
			};

			if (!playlistData.gameInfo[gameInfo.id]) {
				playlistData.gameInfo[gameInfo.id] = gameInfo;
			}
		}

		return playlistData;
	}
}

export default new PlaylistDatabase();
