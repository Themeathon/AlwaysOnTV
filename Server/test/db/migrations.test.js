import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { after, describe, it } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-migrations-'));
process.env.AOTV_DATA_DIR = path.join(tmpDir, 'data');
process.env.AOTV_CACHE_DIR = path.join(tmpDir, 'cache');

const Knex = (await import('knex')).default;
const { closeDatabase, getKnex, initializeDatabase } = await import('../../src/db/index.js');
const { CURRENT_SCHEMA_VERSION, runDatabaseMigrations } = await import('../../src/db/migrations.js');
const { default: NodeSqliteClient } = await import('../../src/db/NodeSqliteClient.js');

function seedLegacyV0Database(dbFile) {
	const db = new DatabaseSync(dbFile);
	db.exec(`
		PRAGMA foreign_keys = ON;
		PRAGMA user_version = 0;

		CREATE TABLE games (
			id TEXT PRIMARY KEY NOT NULL,
			created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			title TEXT NOT NULL,
			thumbnail_url TEXT NOT NULL
		);

		CREATE TABLE videos (
			id TEXT UNIQUE NOT NULL,
			created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			title TEXT NOT NULL,
			gameId TEXT NOT NULL REFERENCES games(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
			thumbnail_url TEXT NOT NULL
		);

		CREATE TABLE playlists (
			id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
			created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
			title TEXT UNIQUE NOT NULL
		);

		CREATE TABLE playlist_videos (
			playlistId INTEGER NOT NULL REFERENCES playlists(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
			"index" INTEGER NOT NULL,
			videoId TEXT NOT NULL REFERENCES videos(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
			UNIQUE(playlistId, "index")
		);

		CREATE TABLE random_playlist (
			videoId TEXT PRIMARY KEY NOT NULL REFERENCES videos(id) ON UPDATE RESTRICT ON DELETE RESTRICT
		);

		INSERT INTO games (id, title, thumbnail_url) VALUES
			('27284', 'Retro', 'https://example.com/retro.jpg'),
			('499973', 'Always On', 'https://example.com/always.jpg');

		INSERT INTO videos (id, title, gameId, thumbnail_url) VALUES
			('vid00000001', 'First Video', '499973', 'https://example.com/v1.jpg'),
			('vid00000002', 'Second Video', '27284', 'https://example.com/v2.jpg');

		INSERT INTO playlists (id, title) VALUES (1, 'Favorites');

		INSERT INTO playlist_videos (playlistId, "index", videoId) VALUES
			(1, 1, 'vid00000001'),
			(1, 2, 'vid00000002');

		INSERT INTO random_playlist (videoId) VALUES ('vid00000001');
	`);
	db.close();
}

describe('Database initialization and migrations', () => {
	after(async () => {
		await closeDatabase();
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('creates all tables, seeds default games, and sets user_version on a fresh DB', async () => {
		const dbFile = path.join(tmpDir, 'fresh.db');
		const knex = await initializeDatabase({ filename: dbFile });
		assert.equal(getKnex(), knex);

		for (const table of ['games', 'videos', 'playlists', 'playlist_videos', 'random_playlist']) {
			assert.equal(await knex.schema.hasTable(table), true, `Expected table ${table} to exist`);
		}

		const games = await knex('games').orderBy('index', 'asc');
		assert.deepEqual(
			games.map(g => ({ id: g.id, title: g.title, index: g.index })),
			[
				{ id: '499973', title: 'Always On', index: 1 },
				{ id: '27284', title: 'Retro', index: 2 },
			],
		);

		const [versionRow] = await knex.raw('PRAGMA user_version');
		assert.equal(Number(versionRow.user_version), CURRENT_SCHEMA_VERSION);

		const [fkRow] = await knex.raw('PRAGMA foreign_keys');
		assert.equal(Number(fkRow.foreign_keys), 1);

		await closeDatabase();
		assert.equal(getKnex(), undefined);
	});

	it('upgrades legacy v0 database through all versions preserving all data and constraints', async () => {
		const dbFile = path.join(tmpDir, 'legacy.db');
		seedLegacyV0Database(dbFile);

		const knex = Knex({
			client: NodeSqliteClient,
			connection: { filename: dbFile },
			useNullAsDefault: true,
		});

		try {
			await knex.raw('PRAGMA foreign_keys = ON');
			const result = await runDatabaseMigrations(knex);
			assert.deepEqual(result, { from: 0, to: CURRENT_SCHEMA_VERSION, ran: 3 });

			const [versionRow] = await knex.raw('PRAGMA user_version');
			assert.equal(Number(versionRow.user_version), CURRENT_SCHEMA_VERSION);

			const [fkRow] = await knex.raw('PRAGMA foreign_keys');
			assert.equal(Number(fkRow.foreign_keys), 1);

			const fkCheck = await knex.raw('PRAGMA foreign_key_check');
			assert.deepEqual(fkCheck, []);

			// v1 backfills games.index ordered by title ('Always On' -> 1, 'Retro' -> 2)
			const games = await knex('games').select('id', 'title', 'index').orderBy('index', 'asc');
			assert.deepEqual(games, [
				{ id: '499973', title: 'Always On', index: 1 },
				{ id: '27284', title: 'Retro', index: 2 },
			]);

			// v1 adds videos.length, source_type, file_path with defaults
			const videos = await knex('videos')
				.select('id', 'title', 'length', 'source_type', 'file_path')
				.orderBy('id');
			assert.deepEqual(videos, [
				{ id: 'vid00000001', title: 'First Video', length: 0, source_type: 'youtube', file_path: '' },
				{ id: 'vid00000002', title: 'Second Video', length: 0, source_type: 'youtube', file_path: '' },
			]);

			// v3 adds empty dates and the channel
			assert.deepEqual(
				await knex('videos').select('published_at', 'recorded_at', 'channel').first(),
				{ published_at: null, recorded_at: null, channel: null },
			);

			// Linked rows preserved
			const pvRows = await knex('playlist_videos').orderBy('index');
			assert.equal(pvRows.length, 2);
			assert.deepEqual(pvRows.map(r => r.videoId), ['vid00000001', 'vid00000002']);

			const randomRows = await knex('random_playlist');
			assert.deepEqual(randomRows.map(r => r.videoId), ['vid00000001']);

			// v2 drops UNIQUE(title) and adds unique youtube_playlist_id
			await knex('playlists').insert({ title: 'Favorites', youtube_playlist_id: null });
			await knex('playlists').insert({ title: 'Favorites', youtube_playlist_id: 'PL_UNIQUE_1' });
			const dupTitleCount = await knex('playlists').where({ title: 'Favorites' });
			assert.equal(dupTitleCount.length, 3);

			await assert.rejects(
				knex('playlists').insert({ title: 'Other', youtube_playlist_id: 'PL_UNIQUE_1' }),
				/UNIQUE constraint failed/i,
			);
		} finally {
			await knex.destroy();
		}
	});

	it('is idempotent when re-running migrations on an up-to-date database', async () => {
		const dbFile = path.join(tmpDir, 'idempotent.db');
		const knex = await initializeDatabase({ filename: dbFile });
		const secondRun = await runDatabaseMigrations(knex);
		assert.deepEqual(secondRun, {
			from: CURRENT_SCHEMA_VERSION,
			to: CURRENT_SCHEMA_VERSION,
			ran: 0,
		});
		await closeDatabase();
	});

	it('throws when database user_version is newer than CURRENT_SCHEMA_VERSION', async () => {
		const dbFile = path.join(tmpDir, 'future.db');
		const knex = await initializeDatabase({ filename: dbFile });
		await knex.raw(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION + 1}`);

		await assert.rejects(
			runDatabaseMigrations(knex),
			/newer than supported/i,
		);
		await closeDatabase();
	});
});
