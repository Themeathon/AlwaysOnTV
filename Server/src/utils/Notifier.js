import { setInterval } from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';

import got from 'got';

import Config from '#utils/Config.js';
import pino from '#utils/Pino.js';
import UpdateChecker from '#utils/UpdateChecker.js';
import { getCookieStatus } from '#utils/ytdl/Cookies.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';

// Only Discord, so this cannot be used to send requests to other machines in the network
export const WEBHOOK_PATTERN = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\d+\/[\w-]+$/;
export const DISCORD_ID_PATTERN = /^\d{17,20}$/;

const CHECK_INTERVAL = 60 * 1000;
const RETRY_PERIOD = 24 * 60 * 60 * 1000;
// The YouTube state flips back to "ok" with every video that happens to work
const YOUTUBE_COOLDOWN = 6 * 60 * 60 * 1000;
// Several players in one OBS all report the same
const STREAM_COOLDOWN = 30 * 1000;

const RED = 0xe53935;
const YELLOW = 0xfbc02d;
const GREEN = 0x43a047;
const BLUE = 0x1e88e5;

const YOUTUBE_PROBLEMS = {
	bot_check: { title: '⚠️ YouTube blocks playback', description: 'YouTube asks for its bot check. Add or renew your YouTube cookies.' },
	failing: { title: '⚠️ YouTube playback keeps failing', description: 'Several videos failed in a row. Updating AlwaysOnTV usually fixes this.' },
	cookies: { title: '⚠️ Your YouTube cookies have expired', description: 'Export fresh ones before YouTube starts blocking playback.' },
};

export default class Notifier {
	// Playback often fails because the internet connection is down, and then so does the message about it
	static retryDelay = 60 * 1000;
	static queue = Promise.resolve();
	static lastSent = new Map();

	static start() {
		setInterval(() => this.check(), CHECK_INTERVAL).unref();
	}

	static isEnabled(type) {
		const { discord_enabled, discord_webhook_url, [type]: enabled } = Config.data.notifications;
		return Boolean(discord_enabled && discord_webhook_url && enabled);
	}

	// An embed: https://docs.discord.com/developers/resources/message#embed-object
	static async post(url, embed, ping) {
		try {
			await got.post(url, {
				json: {
					username: 'AlwaysOnTV',
					// Discord notifies nobody who is only mentioned inside an embed
					content: ping && (ping.type === 'role' ? `<@&${ping.id}>` : `<@${ping.id}>`),
					embeds: [embed],
					allowed_mentions: { parse: [], ...(ping && { [`${ping.type}s`]: [ping.id] }) },
				},
				timeout: { request: 15_000 },
				retry: { limit: 0 },
			});
		} catch (error) {
			const status = error.response?.statusCode;
			const reason = status === 404 || status === 401 ? 'the webhook does not exist (any more)' : status ? `HTTP ${status}` : error.code;
			// No `cause`: got's error contains the URL, and everyone who knows it can post to the channel

			throw Object.assign(new Error(`Discord did not accept the message: ${reason}`), { status });
		}
	}

	// Nobody has to act on a problem that is over
	static getPing(type, { color }) {
		const { ping_enabled, ping_type, ping_id, [`ping_${type}`]: isWanted } = Config.data.notifications;
		if (ping_enabled && ping_id && isWanted && color !== GREEN) return { type: ping_type, id: ping_id };
	}

	// One after the other, so messages that had to wait still arrive in order
	static send(type, message) {
		if (!this.isEnabled(type)) return;

		const now = Date.now();
		let embed = message;
		this.queue = this.queue.then(async () => {
			while (this.isEnabled(type)) {
				try {
					return await this.post(Config.data.notifications.discord_webhook_url, embed, this.getPing(type, message));
				} catch (error) {
					const isRejected = error.status >= 400 && error.status < 500 && error.status !== 429;
					if (isRejected || Date.now() - now > RETRY_PERIOD) return pino.warn(error.message);
				}
				// Discord shows when a message arrived, which is no longer when it happened
				embed = { ...message, description: `${message.description ?? ''}\n-# Happened <t:${Math.floor(now / 1000)}:f>`.trim() };
				await sleep(this.retryDelay, undefined, { ref: false });
			}
		});
	}

	static sendOnce(type, key, cooldown, message) {
		if (!this.isEnabled(type) || Date.now() - (this.lastSent.get(key) ?? 0) < cooldown) return;

		this.lastSent.set(key, Date.now());
		this.send(type, message);
	}

	static get youtubeProblem() {
		if (PlaybackHealth.state !== 'ok') return PlaybackHealth.state;
		return getCookieStatus().state === 'expired' ? 'cookies' : null;
	}

	static check() {
		const problem = this.youtubeProblem;
		if (problem) this.sendOnce('youtube', problem, YOUTUBE_COOLDOWN, { ...YOUTUBE_PROBLEMS[problem], color: YELLOW });

		const release = UpdateChecker.latestRelease;
		if (UpdateChecker.updateAvailable && this.isEnabled('update') && release.version !== Config.data.notifications.last_version) {
			Config.update('notifications', { last_version: release.version });
			this.send('update', { title: `🆕 AlwaysOnTV ${release.version} is available`, description: 'Click the title to see what is new.', url: release.url, color: BLUE });
		}
	}

	static sceneLeft(scene) {
		const cause = YOUTUBE_PROBLEMS[this.youtubeProblem]?.description;
		const next = Config.data.obs.auto_resolve_enabled
			? 'OBS switches back by itself once videos play again.'
			: 'Fix the problem, then click **Resolved** in AlwaysOnTV to switch back.';
		this.send('fallback', {
			title: '📺 Videos stopped playing',
			description: [`OBS switched from "${scene}" to the fallback scene.`, cause, next].filter(Boolean).join('\n'),
			color: RED,
		});
	}

	static sceneRestored(scene) {
		this.send('fallback', { title: '✅ Videos play again', description: `OBS switched back to "${scene}".`, color: GREEN });
	}

	static streamChanged(event) {
		const message = {
			ended: {
				title: '🔴 The stream ended unexpectedly',
				description: Config.data.obs.auto_start_enabled ? 'AlwaysOnTV tries to start it again.' : 'Start it again in OBS.',
				color: RED,
			},
			failed: { title: '❌ The stream stays offline', description: 'AlwaysOnTV could not start it again. Start it in OBS yourself.', color: RED },
			back: { title: '✅ The stream is live again', color: GREEN },
		}[event];
		this.sendOnce('stream', event, STREAM_COOLDOWN, message);
	}
}
