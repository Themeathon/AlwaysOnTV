import PlaylistVideoDatabase from '#db/PlaylistVideoDatabase.js';
import pino from '#utils/Pino.js';
import ytdl from '#utils/ytdl/index.js';

import AbstractDatabase from './AbstractDatabase.js';

class VideoDatabase extends AbstractDatabase {
	constructor() {
		super('videos');
	}

	async createTable() {
		super.createTable();

		if (await this.doesTableExist()) return;

		await this.knex.schema.createTable(this.table_name, table => {
			table.string('id').unique().notNullable().defaultTo(null).comment('YouTube Video ID');

			table.timestamp('created_at').notNullable().defaultTo(this.knex.fn.now()).comment('Video Creation Date');

			table.string('title').notNullable().defaultTo(null).comment('YouTube Video Title');
			table.string('gameId')
				.notNullable()
				.defaultTo(null)
				.references('id').inTable('games')
				.onUpdate('RESTRICT')
				.onDelete('RESTRICT')
				.comment('Game Reference');

			table.string('thumbnail_url').notNullable().defaultTo(null).comment('YouTube Thumbnail URL');

			table.integer('length').notNullable().defaultTo(0).comment('Video Length In Seconds');
			table.string('source_type').notNullable().defaultTo(null).comment('YouTube Video Source Type');
			table.string('file_path').notNullable().defaultTo(null).comment('Video file path');

			table.string('published_at').nullable().comment('YouTube publish date or stream start, ISO 8601 in UTC');
			table.string('recorded_at').nullable().comment('Original date entered by the user, YYYY-MM-DD');
			table.string('channel').nullable().comment('YouTube channel name');
		});
	}

	async getAllVideos(orderBy = 'asc') {
		return this.getKnex()
			.select(
				'videos.id',
				'videos.created_at',
				'videos.title',
				'videos.thumbnail_url',
				'videos.length',
				'videos.source_type',
				'videos.file_path',
				'videos.published_at',
				'videos.recorded_at',
				'videos.channel',
				'games.id as gameId',
				'games.title as gameTitle',
			)
			.join('games', 'videos.gameId', 'games.id')
			.orderBy('videos.created_at', orderBy);
	}

	async getAllVideosWithSource(orderBy = 'asc') {
		return this.getKnex()
			.select(
				'videos.id',
				'videos.created_at',
				'videos.title',
				'videos.thumbnail_url',
				'videos.length',
				'videos.source_type',
				'videos.file_path',
				'videos.published_at',
				'videos.recorded_at',
				'videos.channel',
				'games.id as gameId',
				'games.title as gameTitle',
			)
			.join('games', 'videos.gameId', 'games.id')
			.orderBy('videos.created_at', orderBy);
	}

	async getVideo(id) {
		if (!id) return false;

		const result = await this.getKnex()
			.select(
				'videos.id',
				'videos.title',
				'videos.thumbnail_url',
				'videos.length',
				'videos.source_type',
				'videos.file_path',
				'videos.published_at',
				'videos.recorded_at',
				'videos.channel',
				'games.id as gameId',
				'games.title as gameTitle',
			)
			.join('games', 'videos.gameId', 'games.id')
			.where('videos.id', id)
			.first();

		if (result) {
			const { gameId, gameTitle, ...videoData } = result;
			const videoWithGame = {
				...videoData,
				game: { id: gameId, title: gameTitle },
			};
			return videoWithGame;
		}
		return false;

	}

	async updateVideoLengthIfZero(id, length) {
		if (!id || typeof length !== 'number' || length <= 0) return false;

		try {
			const updatedCount = await this.getKnex()
				.where({ id })
				.where(function() {
					this.whereNull('length').orWhere('length', 0);
				})
				.update({ length });

			return updatedCount > 0;
		} catch (error) {
			pino.error({ err: error }, `Error in updateVideoLengthIfZero for ID ${id}`);
			throw error;
		}
	}

	// Videos from playlist imports and older versions have no date until they are looked up to play
	async fillYouTubeDetails(id, { publishedAt = null, channel = null }) {
		await this.getKnex().where({ id }).whereNull('published_at').update({ published_at: publishedAt, channel });
	}

	async createVideo(data) {
		const { id } = data;

		if (!id || !data) return false;

		if (await super.getByID(id)) {
			return false;
		}

		await this.insert(data);

		return super.getByID(id);
	}

	async updateVideo(id, data) {
		if (!id || !data) return false;

		const video = await super.getByID(id);
		if (!video) {
			return false;
		}

		await this.update({
			id,
		}, data);

		return super.getByID(id);
	}

	async deleteVideo(id, force = false) {
		if (!id) return false;

		const video = await super.getByID(id);
		if (!video) {
			return false;
		}

		if (force) {
			try {
				let playlists = false;

				await this.knex.transaction(async trx => {
					// Remove video from random playlist
					await trx('random_playlist')
						.where('videoId', id)
						.del();

					// Get all playlist IDs that have this video
					playlists = await trx('playlist_videos')
						.where('videoId', id)
						.distinct('playlistId')
						.select('playlistId');

					// Delete video from all playlists
					await trx('playlist_videos')
						.where('videoId', id)
						.del();

					// Delete video itself in the same transaction
					await trx(this.table_name)
						.where({ id })
						.del();
				});

				// Update playlist positions
				if (playlists) {
					for (const playlist of playlists) {
						await PlaylistVideoDatabase.fixPlaylistPositions(playlist.playlistId);
					}
				}

				return true;
			} catch (error) {
				pino.error('Error in VideoDatabase.deleteVideo');
				pino.error(error);
				throw error;
			}
		}

		return this.delete({
			id,
		});
	}

	// v1.1.0 update patch, will be removed in a newer version. Maybe v1.2.0
	async updateVideoLength(id) {
		if (!id) return 0;

		const video = await super.getByID(id);
		if (!video || video.length) return 0;

		const data = await ytdl.getVideoInfo(id);

		const length = data.videoDetails.lengthSeconds;

		await this.update({
			id,
		}, {
			length,
		});

		return length;
	}

	async countLocalVideos() {
		const { count } = await this.getKnex().where('source_type', 'local').count({ count: '*' }).first();
		return Number(count);
	}

	async getRandomLocalVideo() {
		return this.getKnex()
			.select('id', 'title', 'thumbnail_url', 'length', 'source_type')
			.where('source_type', 'local')
			.orderByRaw('RANDOM()')
			.first();
	}

	async getMaxLocalVideoId() {
		const sql_query = this.getKnex()
			.select(this.knex.raw('MAX(CAST(SUBSTR(id, 7) AS INTEGER)) AS max_id_num'))
			.from(this.table_name)
			.where('id', 'like', 'local-%');

		try {
			const result = await sql_query.first();

			const maxNumber = result?.max_id_num;

			return maxNumber || 0;

		} catch (error) {
			pino.error(`Error fetching max local video ID: ${error.message}`);
			return 0;
		}
	}
}

export default new VideoDatabase();
