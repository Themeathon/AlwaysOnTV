import fs from 'node:fs';

import Knex from 'knex';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

import { runDatabaseMigrations } from './migrations.js';
import NodeSqliteClient from './NodeSqliteClient.js';

const NON_TABLE_FILES = new Set(['index.js', 'AbstractDatabase.js', 'migrations.js', 'NodeSqliteClient.js']);

let knex;

export async function initializeDatabase() {
	knex = Knex({
		client: NodeSqliteClient,
		connection: {
			filename: PATHS.db,
		},
		useNullAsDefault: true,
	});
	await knex.raw('PRAGMA foreign_keys = ON');

	const files = await fs.promises.readdir('src/db');

	for (const file of files) {
		if (!file.endsWith('.js')) continue;
		if (NON_TABLE_FILES.has(file)) continue;

		const { default: Database } = await import(`./${file}`);
		await Database.init(knex);
	}

	await runDatabaseMigrations(knex);

	pino.info('Initialized databases');
}
