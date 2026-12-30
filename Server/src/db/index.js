import fs from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import Knex from 'knex';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

import { runDatabaseMigrations } from './migrations.js';
import NodeSqliteClient from './NodeSqliteClient.js';

const DB_DIR = fileURLToPath(new URL('.', import.meta.url));
const NON_TABLE_FILES = new Set(['index.js', 'AbstractDatabase.js', 'migrations.js', 'NodeSqliteClient.js']);
const ORDERED_TABLE_FILES = [
	'GameDatabase.js',
	'VideoDatabase.js',
	'PlaylistDatabase.js',
	'PlaylistVideoDatabase.js',
	'RandomPlaylistDatabase.js',
];

let knex;

export async function initializeDatabase({ filename = PATHS.db } = {}) {
	knex = Knex({
		client: NodeSqliteClient,
		connection: {
			filename,
		},
		useNullAsDefault: true,
	});
	await knex.raw('PRAGMA foreign_keys = ON');

	const tableFiles = (await fs.promises.readdir(DB_DIR))
		.filter(file => file.endsWith('.js') && !NON_TABLE_FILES.has(file));

	const orderedFiles = [
		...ORDERED_TABLE_FILES.filter(file => tableFiles.includes(file)),
		...tableFiles.filter(file => !ORDERED_TABLE_FILES.includes(file)).sort(),
	];

	for (const file of orderedFiles) {
		const { default: Database } = await import(`./${file}`);
		await Database.init(knex);
	}

	await runDatabaseMigrations(knex);

	pino.info('Initialized databases');

	return knex;
}

export function getKnex() {
	return knex;
}

export async function closeDatabase() {
	if (knex) {
		await knex.destroy();
		knex = undefined;
	}
}
