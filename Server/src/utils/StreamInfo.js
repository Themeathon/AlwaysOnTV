import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { setTimeout as sleep } from 'node:timers/promises';

import VideoDatabase from '#db/VideoDatabase.js';
import Config from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

import HistoryQueue from '../queue/HistoryQueue.js';
import RandomPlan from '../queue/RandomPlan.js';
import VideoQueue from '../queue/VideoQueue.js';
import Socket from '../Socket.js';

// OBS compares the times of a file in whole seconds: two writes within one could leave the old text on screen for good.
// A bit more than a second, since timers can fire slightly early.
const WRITE_INTERVAL = 1010;
// A reload of the player must not empty the overlay
const RELOAD_TIME = 5000;
// Same as on the dashboard, so that the end does not jump back and forth between two minutes
const END_TOLERANCE = 15 * 1000;
// On Windows a file cannot be replaced while OBS reads it, so a single failure is normal
const FAILURES_TO_LOG = 5;

const OFFLINE = { state: 'offline', current: null, next: null, previous: null, queue: null };

const pad = number => String(number).padStart(2, '0');

// 3753 → "1:02:33", 245 → "4:05"
function formatLength(seconds) {
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor(seconds / 60) % 60;
	return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(seconds % 60)}`;
}

function formatQueueLength(seconds) {
	const hours = Math.floor(seconds / 3600);
	return `${hours ? `${hours} h ` : ''}${Math.floor(seconds / 60) % 60} min`;
}

function formatTime(date) {
	const time = Config.data.stream_info.clock === '12h'
		? new Date(date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
		: new Date(date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	// Many fonts lack the narrow space before AM and PM
	return time.replace(/\s/g, ' ');
}

// 2016-03-14 → "14 Mar 2016"
const formatDate = day => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
// The day in the time zone of the server, as YYYY-MM-DD
const toDay = date => new Date(date).toLocaleDateString('sv-SE');

export default class StreamInfo {
	// Name → text of every file that is on disk
	static written = new Map();
	static failures = 0;
	static endsAt = 0;

	static async start() {
		process.on('exit', () => this.clear());
		for (const signal of ['SIGINT', 'SIGTERM']) {
			process.once(signal, () => {
				this.clear();
				// The launcher needs to see that the signal ended the process
				process.kill(process.pid, signal);
			});
		}

		for (;;) {
			await this.update();
			await sleep(WRITE_INTERVAL, undefined, { ref: false });
		}
	}

	static async update() {
		const isEnabled = Config.data.stream_info.files_enabled;
		if (!isEnabled && !this.written.size) return;

		try {
			this.write(isEnabled ? await this.getInfo() : OFFLINE);
			if (!isEnabled) this.written.clear();
			this.failures = 0;
		} catch (error) {
			this.failures++;
			if (this.failures === FAILURES_TO_LOG) pino.warn({ err: error }, `Could not write the stream info to ${PATHS.streamInfoDir}, trying again every second`);
		}
	}

	// Nobody updates the files once the server is off
	static clear() {
		if (!this.written.size) return;

		try {
			this.write(OFFLINE);
		} catch { /* the next start empties them */ }
	}

	// Only what has changed. One file that fails does not hold up the others, and is tried again the next time.
	static write(info) {
		const files = Object.entries(this.getTexts(info)).map(([name, text]) => [`${name}.txt`, text]);
		files.push(['info.json', JSON.stringify(info, null, 2)]);
		let failed;

		fs.mkdirSync(PATHS.streamInfoDir, { recursive: true });
		for (const [name, text] of files) {
			if (this.written.get(name) === text) continue;

			const file = path.join(PATHS.streamInfoDir, name);
			try {
				fs.writeFileSync(`${file}.tmp`, text);
				fs.renameSync(`${file}.tmp`, file);
				this.written.set(name, text);
			} catch (error) {
				failed = error;
			}
		}

		if (failed) throw failed;
	}

	// Only looks, and never starts or chooses a video
	static async getInfo() {
		const queued = VideoQueue.getCurrentVideo();
		const isOffline = !Socket.playerSockets.size && Date.now() - Socket.playersLeftAt > RELOAD_TIME;
		if (isOffline || !queued.id) return OFFLINE;

		// Between two videos the last report still belongs to the old one
		const playback = Socket.playback?.playId === queued.play_id ? Socket.playback : null;
		const isStandIn = playback?.id
			&& (Socket.playerSockets.has(playback.socketId) || Date.now() - playback.seenAt < RELOAD_TIME);
		const isPlaying = Boolean(Socket.playback?.isPlaying);
		const [latest, previous] = HistoryQueue.getAll();
		const startedAt = isStandIn ? playback.startedAt : latest?.id === queued.id && latest.played_at;
		const queue = VideoQueue.getAll();
		const upcoming = queue[0] ?? await this.getUpNext();

		const current = await this.describe(isStandIn ? { id: playback.id } : queued);
		const length = Math.round(playback?.length || 0) || current.length;
		const elapsed = Math.floor(playback?.time ?? 0);
		const remaining = length && Math.max(0, length - elapsed);
		const endsAt = this.getEnd(remaining);

		return {
			state: isPlaying ? 'playing' : 'paused',
			current: {
				...current,
				length,
				elapsed,
				remaining,
				started_at: startedAt ? new Date(startedAt).toISOString() : null,
				ends_at: endsAt,
			},
			next: upcoming ? { ...await this.describe(upcoming), starts_at: endsAt } : null,
			previous: previous ? await this.describe(previous) : null,
			queue: { count: queue.length, length: queue.reduce((sum, video) => sum + (video.length || 0), 0) },
		};
	}

	// The random video that was chosen ahead, if the search for it is done and the settings still allow it
	static async getUpNext() {
		if (RandomPlan.mode) return VideoDatabase.getVideo(RandomPlan.getFirst().id);

		const upNext = await Promise.race([VideoQueue.upNext, null]);
		const isAllowed = upNext?.playlistId
			? Config.useEntireRandomPlaylist
			: Config.useRandomPlaylist && !Config.useEntireRandomPlaylist;
		return isAllowed ? upNext?.video : null;
	}

	static getEnd(remaining) {
		if (remaining === null) return null;

		const end = Date.now() + remaining * 1000;
		if (Math.abs(end - this.endsAt) > END_TOLERANCE) this.endsAt = end;
		return new Date(this.endsAt).toISOString();
	}

	// From the database, since the queue and the history keep the title and dates a video had when it was added
	static async describe(copy) {
		return this.pickFields(await VideoDatabase.getVideo(copy.id) || copy);
	}

	// Field by field: file_path contains the user name and folders of this machine
	static pickFields(video) {
		return {
			title: video.title ?? '',
			game: video.game?.title ?? null,
			length: video.length || null,
			channel: video.channel ?? null,
			recorded_at: video.recorded_at ?? (video.published_at ? toDay(video.published_at) : null),
			recorded_at_is_manual: Boolean(video.recorded_at),
			published_at: video.published_at ?? null,
			url: video.source_type === 'youtube' ? `https://youtu.be/${video.id}` : null,
			thumbnail: video.thumbnail_url || null,
		};
	}

	static getTexts({ current, next, previous, queue }) {
		const format = (value, formatter) => (value === null || value === undefined ? '' : formatter(value));

		const texts = {
			'title': current?.title ?? '',
			'game': current?.game ?? '',
			'length': format(current?.length, formatLength),
			'elapsed': format(current?.elapsed, formatLength),
			'remaining': format(current?.remaining, formatLength),
			'ends-at': format(current?.ends_at, formatTime),
			'recorded': format(current?.recorded_at, formatDate),
			'published': format(current?.published_at, date => formatDate(toDay(date))),
			'on-air-since': format(current?.started_at, formatTime),
			'channel': current?.channel ?? '',
			'url': current?.url ?? '',
			'next-title': next?.title ?? '',
			'next-game': next?.game ?? '',
			'next-at': format(next?.starts_at, formatTime),
			'previous-title': previous?.title ?? '',
			'queue-count': format(queue?.count, String),
			'queue-length': format(queue?.length, formatQueueLength),
		};

		// Unknown names stay as they are, so that a typo is easy to spot
		const values = { ...texts, videoTitle: texts.title };
		texts['now-playing'] = current
			? Config.data.stream_info.template.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (match, name) => (Object.hasOwn(values, name) ? values[name] : match))
			: '';
		return texts;
	}
}
