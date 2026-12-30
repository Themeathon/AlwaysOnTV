import pino from '#utils/Pino.js';

// Raise this floor when squashing ancient steps at a major release
export const MIN_SCHEMA_VERSION = 0;

// Keyed by schema version (PRAGMA user_version), NOT app version.
// Only add a step when a change is structural/breaking or needs a backfill.
const MIGRATIONS = [
	{
		version: 1,
		name: 'baseline-columns',
		async up (trx) {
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
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS.at(-1)?.version ?? 0;

async function getUserVersion (knex) {
	const rows = await knex.raw('PRAGMA user_version');
	return Number(rows?.[0]?.user_version ?? 0);
}

async function setUserVersion (knex, version) {
	// PRAGMA does not accept bound parameters in SQLite; version is a validated integer
	await knex.raw(`PRAGMA user_version = ${Number.parseInt(version, 10)}`);
}

export async function runDatabaseMigrations (knex) {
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
		await knex.transaction(async trx => {
			await step.up(trx);
		});
		await setUserVersion(knex, step.version);
	}

	pino.info(`[DB] Migrated schema v${current} -> v${CURRENT_SCHEMA_VERSION}`);
	return { from: current, to: CURRENT_SCHEMA_VERSION, ran: pending.length };
}
