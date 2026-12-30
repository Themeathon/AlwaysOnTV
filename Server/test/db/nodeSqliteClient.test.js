import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';

import Knex from 'knex';

import NodeSqliteClient from '../../src/db/NodeSqliteClient.js';

function createKnex(filename, options = undefined) {
	return Knex({
		client: NodeSqliteClient,
		connection: {
			filename,
			...(options ? { options } : {}),
		},
		useNullAsDefault: true,
	});
}

function registerDialectContractSuite(label, getFilename) {
	describe(`NodeSqliteClient contract (${label})`, () => {
		let knex;

		before(async () => {
			knex = createKnex(getFilename());
			await knex.raw('PRAGMA foreign_keys = ON');
			await knex.schema.createTable('items', table => {
				table.increments('id').primary();
				table.string('name').notNullable().unique();
				table.integer('qty').notNullable().defaultTo(0);
				table.boolean('active').notNullable().defaultTo(true);
				table.integer('created_at').nullable();
				table.string('note').nullable();
			});
			await knex.schema.createTable('tags', table => {
				table.increments('id').primary();
				table.integer('item_id').notNullable().references('id').inTable('items').onDelete('RESTRICT');
				table.string('label').notNullable();
			});
		});

		after(async () => {
			if (knex) await knex.destroy();
		});

		it('supports single insert, batch insert, and onConflict().ignore()', async () => {
			const [firstId] = await knex('items').insert({ name: 'alpha', qty: 10 });
			assert.equal(firstId, 1);

			await knex('items').insert([
				{ name: 'beta', qty: 20 },
				{ name: 'gamma', qty: 30 },
			]);

			const ignored = await knex('items')
				.insert({ name: 'alpha', qty: 999 })
				.onConflict('name')
				.ignore();
			assert.ok(Array.isArray(ignored));

			const rows = await knex('items').select('id', 'name', 'qty').orderBy('id');
			assert.equal(rows.length, 3);
			assert.equal(rows[0].qty, 10);
			assert.deepEqual(rows.map(r => r.name), ['alpha', 'beta', 'gamma']);
		});

		it('supports select, first, pluck, and returns normal Object.prototype rows', async () => {
			const rows = await knex('items').select('name', 'qty').orderBy('name');
			assert.equal(rows.length, 3);
			for (const row of rows) {
				assert.equal(Object.getPrototypeOf(row), Object.prototype);
			}

			const firstRow = await knex('items').where({ name: 'beta' }).first();
			assert.equal(firstRow.name, 'beta');
			assert.equal(Object.getPrototypeOf(firstRow), Object.prototype);

			const names = await knex('items').orderBy('id').pluck('name');
			assert.deepEqual(names, ['alpha', 'beta', 'gamma']);
		});

		it('supports update returning changes, increment, decrement, and whereBetween', async () => {
			const changed = await knex('items').whereBetween('qty', [15, 35]).update({ note: 'in-range' });
			assert.equal(changed, 2);

			const incChanges = await knex('items').where({ name: 'alpha' }).increment('qty', 5);
			assert.equal(incChanges, 1);

			const decChanges = await knex('items').where({ name: 'gamma' }).decrement('qty', 10);
			assert.equal(decChanges, 1);

			const missing = await knex('items').where({ name: 'does-not-exist' }).update({ qty: 1 });
			assert.equal(missing, 0);

			const rows = await knex('items').orderBy('name').select('name', 'qty', 'note');
			assert.deepEqual(rows, [
				{ name: 'alpha', qty: 15, note: null },
				{ name: 'beta', qty: 20, note: 'in-range' },
				{ name: 'gamma', qty: 20, note: 'in-range' },
			]);
		});

		it('supports aggregates (count, sum, max)', async () => {
			const agg = await knex('items')
				.count({ total: '*' })
				.sum({ qtySum: 'qty' })
				.max({ maxQty: 'qty' })
				.first();
			assert.deepEqual(agg, { total: 3, qtySum: 55, maxQty: 20 });
		});

		it('supports raw PRAGMA statements (user_version, foreign_keys, foreign_key_check)', async () => {
			await knex.raw('PRAGMA user_version = 7');
			const versionRows = await knex.raw('PRAGMA user_version');
			assert.equal(Number(versionRows[0].user_version), 7);

			const fkRows = await knex.raw('PRAGMA foreign_keys');
			assert.equal(Number(fkRows[0].foreign_keys), 1);

			const checkRows = await knex.raw('PRAGMA foreign_key_check');
			assert.deepEqual(checkRows, []);
		});

		it('formats boolean, Date, null, and undefined bindings properly', async () => {
			const stamp = new Date('2026-06-15T12:34:56.789Z');
			await knex('items').insert({
				name: 'bindings-row',
				qty: 1,
				active: false,
				created_at: stamp,
				note: undefined,
			});
			await knex('items').insert({
				name: 'bindings-true',
				qty: 2,
				active: true,
				created_at: null,
				note: null,
			});

			const falseRow = await knex('items').where({ name: 'bindings-row' }).first();
			assert.equal(falseRow.active, 0);
			assert.equal(falseRow.created_at, stamp.valueOf());
			assert.equal(falseRow.note, null);

			const trueRow = await knex('items').where({ name: 'bindings-true' }).first();
			assert.equal(trueRow.active, 1);
			assert.equal(trueRow.created_at, null);
			assert.equal(trueRow.note, null);

			const byBool = await knex('items').where({ active: false }).pluck('name');
			assert.deepEqual(byBool, ['bindings-row']);
		});

		it('commits successful transactions and rolls back failed transactions', async () => {
			await knex.transaction(async trx => {
				await trx('items').insert({ name: 'tx-commit', qty: 42 });
			});
			assert.ok(await knex('items').where({ name: 'tx-commit' }).first());

			await assert.rejects(
				knex.transaction(async trx => {
					await trx('items').insert({ name: 'tx-rollback', qty: 99 });
					throw new Error('force rollback');
				}),
				/force rollback/,
			);
			assert.equal(await knex('items').where({ name: 'tx-rollback' }).first(), undefined);
		});

		it('supports del returning affected changes and enforces foreign keys', async () => {
			const item = await knex('items').where({ name: 'tx-commit' }).first();
			await knex('tags').insert({ item_id: item.id, label: 'linked' });

			await assert.rejects(
				knex('items').where({ id: item.id }).del(),
				/FOREIGN KEY/i,
			);

			const tagDeleted = await knex('tags').where({ item_id: item.id }).del();
			assert.equal(tagDeleted, 1);

			const itemDeleted = await knex('items').where({ id: item.id }).del();
			assert.equal(itemDeleted, 1);

			const deleteMissing = await knex('items').where({ id: 999999 }).del();
			assert.equal(deleteMissing, 0);
		});
	});
}

describe('NodeSqliteClient dialect tests', () => {
	const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aotv-sqlite-'));

	after(() => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	registerDialectContractSuite(':memory:', () => ':memory:');
	registerDialectContractSuite('temp file', () => path.join(tmpDir, 'contract.db'));

	it('supports safeIntegers / readBigInts at connection and per-query levels', async () => {
		const bigVal = 9007199254740993n;

		const connKnex = createKnex(':memory:', { safeIntegers: true });
		try {
			await connKnex.raw('CREATE TABLE bigints (id INTEGER PRIMARY KEY, val INTEGER NOT NULL)');
			await connKnex.raw('INSERT INTO bigints (val) VALUES (?)', [bigVal]);
			const row = await connKnex('bigints').first();
			assert.equal(typeof row.val, 'bigint');
			assert.equal(row.val, bigVal);
		} finally {
			await connKnex.destroy();
		}

		const queryKnex = createKnex(':memory:');
		try {
			await queryKnex.raw('CREATE TABLE bigints (id INTEGER PRIMARY KEY, val INTEGER NOT NULL)');
			await queryKnex.raw('INSERT INTO bigints (val) VALUES (?)', [bigVal]);
			const row = await queryKnex('bigints').options({ safeIntegers: true }).first();
			assert.equal(typeof row.val, 'bigint');
			assert.equal(row.val, bigVal);
		} finally {
			await queryKnex.destroy();
		}
	});

	it('supports readOnly and readonly file connections (allows reads, rejects writes)', async () => {
		const dbFile = path.join(tmpDir, 'readonly.db');
		const seedDb = new DatabaseSync(dbFile);
		seedDb.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)');
		seedDb.exec("INSERT INTO notes (body) VALUES ('hello')");
		seedDb.close();

		for (const option of [{ readOnly: true }, { readonly: true }]) {
			const roKnex = createKnex(dbFile, option);
			try {
				const row = await roKnex('notes').first();
				assert.equal(row.body, 'hello');
				await assert.rejects(
					roKnex('notes').insert({ body: 'nope' }),
					/readonly/i,
				);
			} finally {
				await roKnex.destroy();
			}
		}
	});

	it('closes raw connection cleanly on destroy()', async () => {
		const knex = createKnex(path.join(tmpDir, 'destroy.db'));
		const conn = await knex.client.acquireRawConnection();
		assert.equal(conn.isOpen, true);
		await knex.client.destroyRawConnection(conn);
		assert.equal(conn.isOpen, false);

		await knex.destroy();
		await assert.rejects(knex.raw('select 1'));
	});
});
