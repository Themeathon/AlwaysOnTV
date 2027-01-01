import pino from '#utils/Pino.js';

// Raise this floor when squashing ancient steps at a major release
export const MIN_SCHEMA_VERSION = 0;

// Keyed by schema version (PRAGMA user_version), NOT app version.
// Only add a step when a change is structural/breaking or needs a backfill.
const MIGRATIONS = [
	{
		version: 1,
		name: 'baseline-columns',
		async up(trx) {
			if (await trx.schema.hasTable('games') && !(await trx.schema.hasColumn('games', 'index'))) {
				await trx.schema.table('games', table => {
					table.integer('index').notNullable().defaultTo(0);
				});
				const games = await trx('games').select('id').orderBy('title');
				let i = 1;
				for (const game of games) {
					await trx('games').where({ id: game.id }).update({ index: i++ });
				}
			}

			if (await trx.schema.hasTable('videos')) {
				if (!(await trx.schema.hasColumn('videos', 'length'))) {
					await trx.schema.table('videos', table => {
						table.integer('length').notNullable().defaultTo(0);
					});
				}
				if (!(await trx.schema.hasColumn('videos', 'source_type'))) {
					await trx.schema.table('videos', table => {
						table.string('source_type').notNullable().defaultTo('youtube');
					});
				}
				if (!(await trx.schema.hasColumn('videos', 'file_path'))) {
					await trx.schema.table('videos', table => {
						table.string('file_path').notNullable().defaultTo('');
					});
				}
			}
		},
	},
	{
		version: 2,
		name: 'playlists-youtube-id-and-non-unique-title',
		disableForeignKeys: true,
		async up(trx) {
			if (!(await trx.schema.hasTable('playlists'))) return;

			const hasYouTubePlaylistId = await trx.schema.hasColumn('playlists', 'youtube_playlist_id');

			await trx.schema.createTable('playlists_new', table => {
				table.increments('id').notNullable().comment('Incremental Playlist ID');
				table.timestamp('created_at').notNullable().defaultTo(trx.fn.now()).comment('Playlist Creation Date');
				table.string('title').notNullable().defaultTo(null).comment('Playlist Title');
				table.string('youtube_playlist_id').unique().nullable().defaultTo(null).comment('YouTube Playlist ID');
			});

			if (hasYouTubePlaylistId) {
				await trx.raw(
					'INSERT INTO playlists_new (id, created_at, title, youtube_playlist_id) SELECT id, created_at, title, youtube_playlist_id FROM playlists',
				);
			} else {
				await trx.raw(
					'INSERT INTO playlists_new (id, created_at, title) SELECT id, created_at, title FROM playlists',
				);
			}

			await trx.schema.dropTable('playlists');
			await trx.schema.renameTable('playlists_new', 'playlists');
		},
	},
	{
		version: 3,
		name: 'video-dates-and-channel',
		async up(trx) {
			if (!(await trx.schema.hasTable('videos'))) return;

			for (const column of ['published_at', 'recorded_at', 'channel']) {
				if (await trx.schema.hasColumn('videos', column)) continue;
				await trx.schema.table('videos', table => { table.string(column).nullable(); });
			}
		},
	},
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? 0;

async function getUserVersion(knex) {
	const rows = await knex.raw('PRAGMA user_version');
	return Number(rows?.[0]?.user_version ?? 0);
}

async function setUserVersion(knex, version) {
	// PRAGMA does not accept bound parameters in SQLite; version is a validated integer
	await knex.raw(`PRAGMA user_version = ${Number.parseInt(version, 10)}`);
}

export async function runDatabaseMigrations(knex) {
	const current = await getUserVersion(knex);

	if (current > CURRENT_SCHEMA_VERSION) {
		throw new Error(`Database schema v${current} is newer than supported (v${CURRENT_SCHEMA_VERSION})`);
	}
	if (current < MIN_SCHEMA_VERSION) {
		throw new Error(`Database schema v${current} is too old for automatic migration (minimum: v${MIN_SCHEMA_VERSION})`);
	}

	const pending = MIGRATIONS.filter(step => step.version > current);
	if (pending.length === 0) return { from: current, to: current, ran: 0 };

	for (const step of pending) {
		pino.info(`[DB] Running migration v${step.version} (${step.name})...`);

		if (step.disableForeignKeys) {
			// PRAGMA foreign_keys cannot be toggled inside a transaction in SQLite
			await knex.raw('PRAGMA foreign_keys = OFF');
		}

		try {
			await knex.transaction(async trx => {
				await step.up(trx);
			});

			if (step.disableForeignKeys) {
				const violations = await knex.raw('PRAGMA foreign_key_check');
				if (Array.isArray(violations) && violations.length > 0) {
					throw new Error(`Foreign key check failed after migration v${step.version}: ${JSON.stringify(violations)}`);
				}
			}

			await setUserVersion(knex, step.version);
		} finally {
			if (step.disableForeignKeys) {
				await knex.raw('PRAGMA foreign_keys = ON');
			}
		}
	}

	pino.info(`[DB] Migrated schema v${current} -> v${CURRENT_SCHEMA_VERSION}`);
	return { from: current, to: CURRENT_SCHEMA_VERSION, ran: pending.length };
}
