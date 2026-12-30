import { DatabaseSync } from 'node:sqlite';
import Client_SQLite3 from 'knex/lib/dialects/sqlite3/index.js';

export default class NodeSqliteClient extends Client_SQLite3 {
	_driver () {
		return DatabaseSync;
	}

	async acquireRawConnection () {
		const options = this.connectionSettings.options || {};
		const dbOptions = {
			readOnly: Boolean(options.readonly ?? options.readOnly),
		};

		const safeIntegers = this._optSafeIntegers(options);
		if (safeIntegers !== undefined) {
			dbOptions.readBigInts = safeIntegers;
		}

		return new this.driver(this.connectionSettings.filename, dbOptions);
	}

	async destroyRawConnection (connection) {
		if (connection?.isOpen) {
			connection.close();
		}
	}

	async _query (connection, obj) {
		if (!obj.sql) throw new Error('The query is empty');
		if (!connection) throw new Error('No connection provided');

		const statement = connection.prepare(obj.sql);

		const safeIntegers = this._optSafeIntegers(obj.options);
		if (safeIntegers !== undefined) {
			statement.setReadBigInts(safeIntegers);
		}

		const bindings = this._formatBindings(obj.bindings);

		if (statement.columns().length > 0) {
			obj.response = statement.all(...bindings).map(row => ({ ...row }));
			return obj;
		}

		const response = statement.run(...bindings);
		obj.response = response;
		obj.context = {
			lastID: response.lastInsertRowid,
			changes: response.changes,
		};

		return obj;
	}

	_formatBindings (bindings) {
		if (!bindings) {
			return [];
		}

		return bindings.map(binding => {
			if (binding instanceof Date) {
				return binding.valueOf();
			}

			if (typeof binding === 'boolean') {
				return Number(binding);
			}

			return binding;
		});
	}

	_optSafeIntegers (options) {
		if (
			options
			&& typeof options === 'object'
			&& typeof options.safeIntegers === 'boolean'
		) {
			return options.safeIntegers;
		}

		return undefined;
	}
}
