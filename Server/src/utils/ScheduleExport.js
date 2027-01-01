import fs from 'node:fs/promises';
import path from 'node:path';
import { setInterval, setTimeout } from 'node:timers';

import { JSONFile } from 'lowdb/node';

import VideoDatabase from '#db/VideoDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';
import StreamInfo from '#utils/StreamInfo.js';

import RandomPlan, { MAX_PLANNED } from '../queue/RandomPlan.js';
import VideoQueue from '../queue/VideoQueue.js';
import Socket from '../Socket.js';

export const SCHEDULE_PATH = path.join(PATHS.streamInfoDir, 'schedule.json');

// Several changes in a row become one file
const WRITE_DELAY = 3000;
// Finds pauses, seeks and changes in the library, which do not report themselves
const CHECK_INTERVAL = 15 * 1000;

export default class ScheduleExport {
	// Renames a temporary file, so nobody reads half a file
	static file = new JSONFile(SCHEDULE_PATH);
	static queue = Promise.resolve();
	static timer = null;
	static latest = null;
	static content = '';
	static isWritten = false;
	static hasFailed = false;

	static get isEnabled() {
		return Config.data.stream_info.schedule_enabled;
	}

	static start() {
		this.request();
		setInterval(() => this.request(), CHECK_INTERVAL).unref();
	}

	static request() {
		// Also runs once after it was turned off, which empties the plan
		if (!this.isEnabled && !RandomPlan.getData().mode) return;

		this.timer ??= setTimeout(() => {
			this.timer = null;
			this.run().catch(error => pino.error({ err: error }, 'Could not update the schedule'));
		}, WRITE_DELAY).unref();
	}

	// One after the other, so an older state never replaces a newer one. Resolves to what the file contains.
	static run() {
		const result = this.queue.then(() => this.update());
		this.queue = result.catch(() => {});
		return result;
	}

	static async update() {
		// Between two videos neither the old nor the new one is right
		await VideoQueue.advancing?.catch(() => {});

		const playing = VideoQueue.getCurrentVideo();
		const { current } = await StreamInfo.getInfo();
		const timeLeft = current?.remaining ?? playing.length ?? 0;
		const queued = VideoQueue.getAll().reduce((sum, video) => sum + (video.length || 0), 0);
		const isNewFirst = await RandomPlan.update(timeLeft + queued, playing.id);
		if (isNewFirst && !VideoQueue.hasItems()) VideoQueue.prefetchUpcomingVideos();
		// A planned video may have a new title
		Socket.broadcastPlan();
		if (!this.isEnabled) {
			this.latest = null;
			this.content = '';
			return null;
		}

		const schedule = await this.getSchedule();
		const content = JSON.stringify(schedule);
		if (content !== this.content) {
			this.latest = { updated_at: new Date().toISOString(), ...schedule };
			this.content = content;
			this.isWritten = false;
		}
		if (!this.isWritten) await this.write();
		return this.latest;
	}

	static async write() {
		try {
			await fs.mkdir(PATHS.streamInfoDir, { recursive: true });
			await this.file.write(this.latest);
			this.isWritten = true;
			this.hasFailed = false;
		} catch (error) {
			if (!this.hasFailed) pino.error({ err: error }, `Could not write ${SCHEDULE_PATH}, trying again until it works`);
			this.hasFailed = true;
		}
	}

	// The current video and its end come from the stream info, so that both always agree
	static async getSchedule() {
		const library = new Map((await VideoDatabase.getAllVideos()).map(({ gameTitle, ...video }) => [video.id, { ...video, game: { title: gameTitle } }]));
		const { current } = await StreamInfo.getInfo();
		let end = current?.ends_at ?? null;

		// Thumbnails of local videos only work on this server
		const withPublicThumbnail = fields => ({ ...fields, thumbnail: /^https?:/.test(fields.thumbnail) ? fields.thumbnail : null });
		const addItem = (video, random) => {
			const fields = StreamInfo.pickFields(library.get(video.id) ?? video);
			const starts_at = end;
			end &&= new Date(Date.parse(end) + (fields.length ?? 0) * 1000).toISOString();
			return { ...withPublicThumbnail(fields), starts_at, ends_at: end, random };
		};

		const planned = RandomPlan.getAll().slice(0, MAX_PLANNED).filter(({ id }) => library.has(id));
		const items = [
			...VideoQueue.getAll().map(video => addItem(video, false)),
			...planned.map(video => addItem(video, true)),
		];

		let playing = null;
		if (current) {
			const { started_at: starts_at, ...fields } = current;
			playing = { ...withPublicThumbnail(fields), starts_at };
			// Both change every second
			delete playing.elapsed;
			delete playing.remaining;
		}

		return {
			current: playing,
			items,
			ends_at: end,
			then: Config.useRandomPlaylist || Config.useEntireRandomPlaylist ? 'random' : 'nothing',
		};
	}
}
