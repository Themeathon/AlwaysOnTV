import { copyFile } from 'node:fs/promises';

import { Low } from 'lowdb';
import { JSONFile } from 'lowdb/node';

import pino from '#utils/Pino.js';

export default class AbstractQueue {
	constructor(path, maxLength = -1) {
		this.path = path;
		this.maxLength = maxLength;

		const adapter = new JSONFile(path);

		this.db = new Low(adapter, this.getDefaultData());
		this.ready = this.load(path);
	}

	// Never rejects: a file damaged by a power loss must not keep the server from starting
	async load(path) {
		try {
			await this.db.read();
			if (!Array.isArray(this.db.data.items)) throw new Error('The file has no list of items');
		} catch (error) {
			pino.error({ err: error }, `Could not read ${path}, starting with an empty one. The old file is kept as ${path}.corrupt`);
			this.db.data = this.getDefaultData();
			await copyFile(path, `${path}.corrupt`).catch(copyError => pino.error({ err: copyError }, `Could not copy ${path}`));
		}

		// v2.4.1 could save `false` in place of a video
		this.db.data.items = this.db.data.items.filter(item => item?.id);
	}

	// Goes on from memory when the disk is full: failing here would lose the video that was just taken
	// off the queue. The next save that works writes everything.
	async save() {
		try {
			await this.db.write();
		} catch (error) {
			pino.error({ err: error }, `Could not save ${this.path}, going on without`);
		}
	}

	getDefaultData() {
		return {
			items: [],
		};
	}

	onQueueChange() {}

	async limitLength() {
		if (this.maxLength === -1) return;

		const items = this.getAll();

		items.length = Math.min(items.length, this.maxLength);
	}

	async clear() {
		const items = this.getAll();

		items.length = 0;

		await this.save();

		this.onQueueChange();

		return this.db.data;
	}

	get(index) {
		const items = this.getAll();

		if (index < 0 || index >= items.length) {
			pino.error('Error in AbstractQueue.get - Invalid index');
			pino.error(`Index: ${index}`);
			return false;
		}

		return items[index];
	}

	getData() {
		return this.db.data;
	}

	getAll() {
		return this.getData().items;
	}

	async add(elements) {
		elements = [elements].flat().filter(Boolean);
		if (!elements.length) return this.db.data;

		const items = this.getAll();
		items.push(...elements);

		this.limitLength();

		await this.save();

		this.onQueueChange();

		return this.db.data;
	}

	async addFirst(elements) {
		elements = [elements].flat().filter(Boolean);
		if (!elements.length) return this.db.data;

		const items = this.getAll();
		items.unshift(...elements);

		this.limitLength();

		await this.save();

		this.onQueueChange();

		return this.db.data;
	}

	async remove(index) {
		const items = this.getAll();

		if (index < 0 || index >= items.length) {
			pino.error('Error in AbstractQueue.remove - Invalid index');
			pino.error(`Index: ${index}`);
			return false;
		}

		items.splice(index, 1);

		await this.save();

		this.onQueueChange();

		return this.db.data;
	}

	async removeVideo(id) {
		const items = this.getAll();
		const rest = items.filter(item => item.id !== id);
		if (rest.length === items.length) return;

		this.db.data.items = rest;

		await this.save();

		this.onQueueChange();
	}

	async move(index, newIndex) {
		const items = this.getAll();

		if (!this.hasItems()) {
			return 'No items in the queue';
		}

		if (newIndex === 'start') newIndex = 0;
		else if (newIndex === 'end') newIndex = items.length - 1;

		index = Math.min(Math.max(index, 0), items.length - 1);
		newIndex = Math.min(Math.max(newIndex, 0), items.length - 1);

		if (index === newIndex) {
			return 'index matches newIndex';
		}

		const item = items.splice(index, 1)[0];

		items.splice(newIndex, 0, item);

		await this.save();

		this.onQueueChange();

		return this.db.data;
	}

	hasItems() {
		return this.getAll().length > 0;
	}

	getFirst() {
		if (!(this.hasItems())) return false;

		return this.get(0);
	}

	async getAndAdvance() {
		if (!(this.hasItems())) return false;

		const items = this.getAll();

		const result = items.shift();

		await this.save();

		this.onQueueChange();

		return result;
	}

	async advanceQueue() {
		if (!(this.hasItems())) return false;

		const items = this.getAll();

		items.shift();

		await this.save();

		this.onQueueChange();

		return items[0];
	}
}
