import fs from 'node:fs';
import Knex from 'knex';
import pino from '#utils/Pino.js';
import { PATHS } from '#utils/Paths.js';
import { runDatabaseMigrations } from './migrations.js';

let knex;

export async function initializeDatabase () {
	knex = Knex({
		client: 'better-sqlite3',
		connection: {
			filename: PATHS.db,
		},
		useNullAsDefault: true,
	});
	await knex.raw('PRAGMA foreign_keys = ON');

	const files = await fs.promises.readdir('src/db');

	for (const file of files) {
		if (!file.endsWith('.js')) continue;
		if (file === 'index.js' || file === 'AbstractDatabase.js' || file === 'migrations.js') continue;

		const { default: Database } = await import(`./${file}`);
		await Database.init(knex);
	}

	await runDatabaseMigrations(knex);

	pino.info('Initialized databases');
}
