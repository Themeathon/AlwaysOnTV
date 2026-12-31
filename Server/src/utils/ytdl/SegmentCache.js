import got from 'got';

import pino from '#utils/Pino.js';
import { withCookies } from '#utils/ytdl/Cookies.js';

// Seconds of media to keep from the start of a format: enough for init, index and the first segment
// (YouTube segments are about 5 s), with room for bitrate peaks
const PREFIX_SECONDS = 12;
const MIN_PREFIX_BYTES = 512 * 1024;
const MAX_PREFIX_BYTES = 16 * 1024 * 1024;
// Formats kept at once; the prefetch only warms the next video, so a few entries cover skips too
const MAX_ENTRIES = 6;

// The first bytes of upcoming videos, so the first requests of a new video never wait on YouTube
class SegmentCache {
	entries = new Map();
	pending = new Map();

	key(videoId, formatId) {
		return `${videoId}/${formatId}`;
	}

	// Prefetches can overlap (a queue change while one runs), so they share one download per format
	warm(videoId, format) {
		const key = this.key(videoId, format.format_id);
		if (this.entries.has(key)) return Promise.resolve();

		if (!this.pending.has(key)) {this.pending.set(key, this.download(key, format).finally(() => this.pending.delete(key)));}

		return this.pending.get(key);
	}

	async download(key, format) {
		const estimate = Math.round((format.tbr || 0) * 1000 / 8 * PREFIX_SECONDS);
		let end = Math.min(Math.max(estimate, MIN_PREFIX_BYTES), MAX_PREFIX_BYTES) - 1;
		if (format.filesize) end = Math.min(end, format.filesize - 1);

		const response = await got(format.url, {
			headers: withCookies({ ...format.http_headers, range: `bytes=0-${end}` }, format.url),
			responseType: 'buffer',
			decompress: false,
			timeout: { request: 60_000 },
		});

		const total = response.headers['content-range']?.split('/')[1];
		this.entries.set(key, {
			body: response.body,
			total,
			contentType: response.headers['content-type'],
		});

		while (this.entries.size > MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value);

		pino.info(`[SegmentCache] Cached first ${Math.round(response.body.length / 1024)} KB of ${key}`);
	}

	// Returns a ready 206 response for a range that lies fully in the cached prefix, else null
	get(videoId, formatId, range) {
		const entry = this.entries.get(this.key(videoId, formatId));
		const match = range?.match(/^bytes=(\d+)-(\d+)$/);
		if (!entry || !match) return null;

		const start = Number(match[1]);
		const end = Number(match[2]);
		if (start > end || end >= entry.body.length) return null;

		return {
			body: entry.body.subarray(start, end + 1),
			headers: {
				'content-type': entry.contentType,
				'content-length': String(end - start + 1),
				'content-range': `bytes ${start}-${end}/${entry.total ?? '*'}`,
				'accept-ranges': 'bytes',
			},
		};
	}
}

export default new SegmentCache();
