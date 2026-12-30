import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { after, before, beforeEach, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-repos-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const { closeDatabase, initializeDatabase } = await import('../../src/db/index.js');
const { default: GameDatabase } = await import('../../src/db/GameDatabase.js');
const { default: PlaylistDatabase } = await import('../../src/db/PlaylistDatabase.js');
const { default: PlaylistVideoDatabase } = await import('../../src/db/PlaylistVideoDatabase.js');
const { default: RandomPlaylistDatabase } = await import('../../src/db/RandomPlaylistDatabase.js');
const { default: VideoDatabase } = await import('../../src/db/VideoDatabase.js');

async function seedVideo(knex, overrides = {}) {
	return VideoDatabase.createVideo({
		id: 'yt000000001',
		title: 'Sample Video',
		gameId: '499973',
		thumbnail_url: 'https://example.com/thumb.jpg',
		length: 120,
		source_type: 'youtube',
		file_path: '',
		...overrides,
	});
}

describe('Database repositories', () => {
	let knex;

	before(async () => {
		knex = await initializeDatabase({ filename: path.join(tmpDir, 'repos.db') });
	});

	beforeEach(async () => {
		await knex('random_playlist').del();
		await knex('playlist_videos').del();
		await knex('playlists').del();
		await knex('videos').del();
		await knex('games').whereNotIn('id', ['499973', '27284']).del();
		await knex('games').where({ id: '499973' }).update({ title: 'Always On', index: 1 });
		await knex('games').where({ id: '27284' }).update({ title: 'Retro', index: 2 });
	});

	after(async () => {
		await closeDatabase();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	describe('GameDatabase', () => {
		it('supports CRUD, sorting, name search, moveGame, and fixIndices', async () => {
			const defaults = await GameDatabase.getAllGames('asc');
			assert.deepEqual(defaults.map(g => g.id), ['499973', '27284']);

			const created = await GameDatabase.createGame('1001', 'Zelda', 'https://example.com/zelda.jpg');
			assert.equal(created.id, '1001');
			assert.equal(created.index, 3);
			assert.equal(await GameDatabase.createGame('1001', 'Dup', 'https://example.com/d.jpg'), false);

			const updated = await GameDatabase.updateGame('1001', { title: 'The Legend of Zelda' });
			assert.equal(updated.title, 'The Legend of Zelda');

			const desc = await GameDatabase.getAllGames('desc');
			assert.deepEqual(desc.map(g => g.id), ['1001', '27284', '499973']);

			const found = await GameDatabase.getGamesByName('zelda');
			assert.equal(found.length, 1);
			assert.equal(found[0].id, '1001');

			// Move up (3 -> 1)
			assert.equal(await GameDatabase.moveGame('1001', 1), true);
			assert.deepEqual((await GameDatabase.getAllGames('asc')).map(g => g.id), ['1001', '499973', '27284']);

			// Move down (1 -> 3)
			assert.equal(await GameDatabase.moveGame('1001', 3), true);
			assert.deepEqual((await GameDatabase.getAllGames('asc')).map(g => g.id), ['499973', '27284', '1001']);

			// fixIndices closes gaps
			await knex('games').where({ id: '1001' }).update({ index: 10 });
			await GameDatabase.fixIndices();
			assert.deepEqual((await GameDatabase.getAllGames('asc')).map(g => g.index), [1, 2, 3]);
		});

		it('rejects deleteGame without force when videos reference it, and reassigns with force=true', async () => {
			await GameDatabase.createGame('2002', 'Mario', 'https://example.com/mario.jpg');
			await seedVideo(knex, { id: 'vid_mario_1', gameId: '2002' });

			await assert.rejects(
				GameDatabase.deleteGame('2002', false),
				/FOREIGN KEY/i,
			);

			assert.equal(await GameDatabase.deleteGame('2002', true), true);
			assert.equal(await GameDatabase.getByID('2002'), undefined);

			const video = await VideoDatabase.getVideo('vid_mario_1');
			assert.equal(video.game.id, '499973');
			assert.deepEqual((await GameDatabase.getAllGames('asc')).map(g => g.index), [1, 2]);
		});
	});

	describe('VideoDatabase', () => {
		it('supports CRUD, nested game shape, updateVideoLengthIfZero, and local video queries', async () => {
			await seedVideo(knex, { id: 'yt_zero_len', title: 'Zero Length', length: 0 });

			const video = await VideoDatabase.getVideo('yt_zero_len');
			assert.deepEqual(video.game, { id: '499973', title: 'Always On' });
			assert.equal(video.title, 'Zero Length');

			assert.equal(await VideoDatabase.updateVideoLengthIfZero('yt_zero_len', 245), true);
			assert.equal(await VideoDatabase.updateVideoLengthIfZero('yt_zero_len', 999), false);
			assert.equal((await VideoDatabase.getByID('yt_zero_len')).length, 245);

			const updated = await VideoDatabase.updateVideo('yt_zero_len', { title: 'Updated Title' });
			assert.equal(updated.title, 'Updated Title');

			assert.equal(await VideoDatabase.countLocalVideos(), 0);
			assert.equal(await VideoDatabase.getMaxLocalVideoId(), 0);

			await seedVideo(knex, { id: 'local-1', source_type: 'local', file_path: '/tmp/a.mp4' });
			await seedVideo(knex, { id: 'local-12', source_type: 'local', file_path: '/tmp/b.mp4' });
			assert.equal(await VideoDatabase.countLocalVideos(), 2);
			assert.equal(await VideoDatabase.getMaxLocalVideoId(), 12);

			const randomLocal = await VideoDatabase.getRandomLocalVideo();
			assert.ok(['local-1', 'local-12'].includes(randomLocal.id));
		});

		it('rejects deleteVideo without force on FK and cascades + reindexes playlists with force=true', async () => {
			await seedVideo(knex, { id: 'v1' });
			await seedVideo(knex, { id: 'v2' });
			await seedVideo(knex, { id: 'v3' });

			const pl = await PlaylistDatabase.createPlaylist('Test');
			await PlaylistVideoDatabase.addVideosToPlaylist(pl.id, ['v1', 'v2', 'v3']);
			await RandomPlaylistDatabase.addVideos(['v2']);

			await assert.rejects(VideoDatabase.deleteVideo('v2', false), /FOREIGN KEY/i);

			assert.equal(await VideoDatabase.deleteVideo('v2', true), true);
			assert.equal(await VideoDatabase.getByID('v2'), undefined);

			const randomRows = await knex('random_playlist').where({ videoId: 'v2' });
			assert.equal(randomRows.length, 0);

			const remaining = await knex('playlist_videos').where({ playlistId: pl.id }).orderBy('index');
			assert.deepEqual(
				remaining.map(r => ({ videoId: r.videoId, index: r.index })),
				[
					{ videoId: 'v1', index: 1 },
					{ videoId: 'v3', index: 2 },
				],
			);
		});
	});

	describe('PlaylistDatabase', () => {
		it('allows duplicate manual playlist titles and supports update/delete', async () => {
			const p1 = await PlaylistDatabase.createPlaylist('Chill Vibes');
			const p2 = await PlaylistDatabase.createPlaylist('Chill Vibes');
			assert.notEqual(p1.id, p2.id);
			assert.equal(p1.title, p2.title);

			const updated = await PlaylistDatabase.updatePlaylist(p1.id, 'Evening Vibes');
			assert.equal(updated.title, 'Evening Vibes');

			assert.equal(await PlaylistDatabase.deletePlaylist(p2.id, true), true);
			assert.equal(await PlaylistDatabase.getByID(p2.id), undefined);
		});

		it('creates YouTube playlists and incrementally syncs new videos by youtube_playlist_id', async () => {
			const initial = await PlaylistDatabase.createPlaylist(
				'',
				{
					id: 'PL_SYNC_TEST_1',
					title: 'Synced Mix',
					videos: [
						{ id: 'sync_v1', title: 'Sync 1', thumbnail_url: 'https://example.com/1.jpg', length: 60, source_type: 'youtube' },
						{ id: 'sync_v2', title: 'Sync 2', thumbnail_url: 'https://example.com/2.jpg', length: 90, source_type: 'youtube' },
					],
				},
				true,
			);
			assert.equal(initial.updated, false);
			assert.equal(initial.addedVideosCount, 2);
			assert.equal(initial.youtube_playlist_id, 'PL_SYNC_TEST_1');
			assert.equal((await RandomPlaylistDatabase.getAll()).videoCount, 2);

			// Re-sync with one existing and one new video, addNewToRandomPlaylist = false
			const synced = await PlaylistDatabase.createPlaylist(
				'Ignored Title Override',
				{
					id: 'PL_SYNC_TEST_1',
					title: 'Synced Mix',
					videos: [
						{ id: 'sync_v1', title: 'Sync 1', thumbnail_url: 'https://example.com/1.jpg', length: 60, source_type: 'youtube' },
						{ id: 'sync_v3', title: 'Sync 3', thumbnail_url: 'https://example.com/3.jpg', length: 120, source_type: 'youtube' },
					],
				},
				false,
			);
			assert.equal(synced.id, initial.id);
			assert.equal(synced.updated, true);
			assert.equal(synced.addedVideosCount, 1);

			// sync_v3 should NOT have been added to random_playlist
			assert.equal((await RandomPlaylistDatabase.getAll()).videoCount, 2);

			const full = await PlaylistDatabase.getPlaylistWithVideosAndGames(initial.id);
			assert.deepEqual(
				full.videos,
				[
					{ id: 'sync_v1', index: 1 },
					{ id: 'sync_v2', index: 2 },
					{ id: 'sync_v3', index: 3 },
				],
			);
			assert.equal(full.videoInfo.sync_v3.title, 'Sync 3');
			assert.equal(full.gameInfo['499973'].title, 'Always On');
		});
	});

	describe('PlaylistVideoDatabase', () => {
		it('adds, deletes, moves videos up and down, and fixes positions', async () => {
			await seedVideo(knex, { id: 'pv1' });
			await seedVideo(knex, { id: 'pv2' });
			await seedVideo(knex, { id: 'pv3' });
			await seedVideo(knex, { id: 'pv4' });
			const pl = await PlaylistDatabase.createPlaylist('Order Test');

			assert.equal(await PlaylistVideoDatabase.addVideosToPlaylist(pl.id, ['pv1', 'pv2', 'pv3', 'pv4']), true);

			// Move down: 1 -> 3
			assert.equal(await PlaylistVideoDatabase.moveVideoToIndex(pl.id, 1, 3), true);
			let rows = await knex('playlist_videos').where({ playlistId: pl.id }).orderBy('index');
			assert.deepEqual(rows.map(r => r.videoId), ['pv2', 'pv3', 'pv1', 'pv4']);

			// Move up: 4 -> 2
			assert.equal(await PlaylistVideoDatabase.moveVideoToIndex(pl.id, 4, 2), true);
			rows = await knex('playlist_videos').where({ playlistId: pl.id }).orderBy('index');
			assert.deepEqual(rows.map(r => r.videoId), ['pv2', 'pv4', 'pv3', 'pv1']);

			// Delete and verify reindexing
			assert.equal(await PlaylistVideoDatabase.deleteVideoFromPlaylist(pl.id, 2), true);
			rows = await knex('playlist_videos').where({ playlistId: pl.id }).orderBy('index');
			assert.deepEqual(
				rows.map(r => ({ videoId: r.videoId, index: r.index })),
				[
					{ videoId: 'pv2', index: 1 },
					{ videoId: 'pv3', index: 2 },
					{ videoId: 'pv1', index: 3 },
				],
			);

			// Fix gaps
			await knex('playlist_videos').where({ playlistId: pl.id, index: 3 }).update({ index: 9 });
			assert.equal(await PlaylistVideoDatabase.fixPlaylistPositions(pl.id), true);
			rows = await knex('playlist_videos').where({ playlistId: pl.id }).orderBy('index');
			assert.deepEqual(rows.map(r => r.index), [1, 2, 3]);
		});
	});

	describe('RandomPlaylistDatabase', () => {
		it('dedupes existing IDs, rejects missing IDs, returns random videos, and deletes entries', async () => {
			await seedVideo(knex, { id: 'rp1', length: 60 });
			await seedVideo(knex, { id: 'rp2', length: 120 });

			assert.equal(await RandomPlaylistDatabase.getRandomVideo(), false);

			const firstAdd = await RandomPlaylistDatabase.addVideos(['rp1', 'missing_id']);
			assert.deepEqual(firstAdd, { inserted: ['rp1'], failed: ['missing_id'] });

			const secondAdd = await RandomPlaylistDatabase.addVideos(['rp1', 'rp2']);
			assert.deepEqual(secondAdd, { inserted: ['rp2'], failed: ['rp1'] });

			const all = await RandomPlaylistDatabase.getAll();
			assert.equal(all.videoCount, 2);
			assert.equal(all.playlistLength, 180);

			const one = await RandomPlaylistDatabase.getRandomVideo(1);
			assert.ok(['rp1', 'rp2'].includes(one.id));

			const many = await RandomPlaylistDatabase.getRandomVideo(2);
			assert.equal(many.length, 2);

			const deleted = await RandomPlaylistDatabase.deleteVideos(['rp1', 'not_there']);
			assert.deepEqual(deleted, { deleted: ['rp1'], failed: ['not_there'] });
			assert.equal((await RandomPlaylistDatabase.getAll()).videoCount, 1);

			assert.equal(await RandomPlaylistDatabase.deleteAllVideos(), true);
			assert.equal((await RandomPlaylistDatabase.getAll()).videoCount, 0);
		});
	});
});
