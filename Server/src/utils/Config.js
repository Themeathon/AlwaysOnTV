import { hash, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import process from 'node:process';

import { LowSync } from 'lowdb';
import { JSONFileSync } from 'lowdb/node';

import { PATHS } from '#utils/Paths.js';
import pino from '#utils/Pino.js';

// Keyed by config_version, NOT app version. Additive fields are filled by mergeDefaults automatically.
const CURRENT_CONFIG_VERSION = 2;
const CONFIG_MIGRATIONS = [
	// The clock was part of the stream info before it applied to the whole app
	{
		version: 2,
		up: data => {
			if (data.stream_info.clock === '12h') data.formats.clock = '12h';
			delete data.stream_info.clock;
		},
	},
];

function isPlainObject(value) {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// Browsers send the password URL-encoded in the cookie and the Authorization header
function decodePassword(password) {
	try {
		return decodeURIComponent(password);
	} catch {
		return password;
	}
}

// Takes the same time for every wrong value
const isSame = (a, b) => timingSafeEqual(hash('sha256', a, 'buffer'), hash('sha256', b, 'buffer'));

export function mergeDefaults(target, defaults) {
	let changed = false;
	for (const [key, defaultValue] of Object.entries(defaults)) {
		if (target[key] === undefined) {
			target[key] = structuredClone(defaultValue);
			changed = true;
		} else if (isPlainObject(defaultValue) && isPlainObject(target[key])) {
			if (mergeDefaults(target[key], defaultValue)) changed = true;
		}
	}
	return changed;
}

// A function, not YouTubeConfig.getDefaultData: Config's static block runs before YouTubeConfig is defined
const youtubeDefaults = () => ({
	enabled: false,
	title_replacement: '[24/7 AlwaysOnTV] {{videoTitle}}',

	client_id: '',
	client_secret: '',
	access_token: '',
	refresh_token: '',
	expires_at: 0,

	// { id, title } of the connected channel
	channel: null,
});

export default class Config {
	static {
		this.path = PATHS.config;

		const adapter = new JSONFileSync(this.path);

		this.db = new LowSync(adapter, this.getDefaultData());
		this.load();

		if (process.env.NODE_ENV !== 'test' && process.env.AOTV_DISABLE_CONFIG_WATCHER !== '1') {
			// Also fires for the server's own saves, where loading the file again changes nothing
			fs.watchFile(this.path, { interval: 1000, persistent: false }, () => {
				try {
					this.load();
				} catch (error) {
					pino.error(`Could not reload config.json, keeping the current settings: ${error.message}`);
				}
			});
		}
	}

	static getDefaultData() {
		return {
			config_version: CURRENT_CONFIG_VERSION,
			password: 'AlwaysOnTV',
			password_enabled: true,
			// Opens only what the player needs. Empty until someone creates a player link.
			player: {
				key: '',
			},
			server: {
				port: 8085,
				api_url: 'http://localhost:8085/api',
			},
			twitch: {
				enabled: false,
				title_replacement: '[24/7 AlwaysOnTV] {{videoTitle}}',

				client_id: '',
				client_secret: '',
				access_token: '',
				refresh_token: '',
				expires_at: 0,
				channel_id: '',

				app_access_token: '',
				app_expires_at: 0,
			},
			youtube: youtubeDefaults(),
			max_video_quality: 1080,
			use_random_playlist: true,
			use_entire_random_playlist: false,
			prefetch_queue_amount: 1,
			youtube_playback_mode: 'stream',
			local_media_fallback: false,
			star_prompt_seen: false,
			// For the web interface and the text files. The JSON of the stream info always uses the standard formats.
			formats: {
				// One of DATE_FORMATS in Formats.js
				date: 'D MMM YYYY',
				// '24h' or '12h'
				clock: '24h',
				// 0 is Sunday, 1 Monday, 6 Saturday
				week_start: 1,
			},
			update_check: {
				enabled: true,
				// Also offers pre-releases, such as v3.0.0-beta.1
				beta: false,
				dismissed_version: '',
			},
			obs: {
				restart_enabled: false,
				restart_minutes: 12 * 60,
				restart_pause_seconds: 60,
				restart_wait_enabled: false,
				restart_max_wait_minutes: 60,
				auto_start_enabled: false,
				fallback_enabled: false,
				fallback_scene: '',
				auto_resolve_enabled: false,
				// { scene, since } while OBS shows the fallback scene. Saved, because fixing the problem may take a server restart.
				incident: null,
			},
			notifications: {
				discord_enabled: false,
				discord_webhook_url: '',
				ping_enabled: false,
				// 'user' or 'role'
				ping_type: 'user',
				ping_id: '',
				ping_fallback: false,
				ping_stream: false,
				ping_youtube: false,
				ping_update: false,
				fallback: false,
				stream: false,
				youtube: false,
				update: false,
				// The last release that was announced
				last_version: '',
			},
			stream_info: {
				files_enabled: false,
				web_enabled: false,
				schedule_enabled: false,
				// Only reads the stream info. Empty until the web address is turned on.
				key: '',
				template: '{{title}} ({{game}})',
			},
			local_media: {
				base_paths: [
					'',
				],
			},
		};
	}

	static load() {
		this.db.read();
		const data = this.db.data;
		let changed = mergeDefaults(data, this.getDefaultData());

		const current = Number(data.config_version ?? 0);
		for (const step of CONFIG_MIGRATIONS) {
			if (step.version > current) {
				step.up(data);
				data.config_version = step.version;
				changed = true;
			}
		}

		if (data.config_version !== CURRENT_CONFIG_VERSION) {
			data.config_version = CURRENT_CONFIG_VERSION;
			changed = true;
		}

		if (changed) this.save();
		else this.onChange?.();
		return data;
	}

	static save() {
		this.db.write();

		try {
			// lowdb replaces the file on every write, so its mode is lost each time
			fs.chmodSync(this.path, 0o600);
		} catch (error) {
			pino.warn(`Could not restrict access to config.json: ${error.message}`);
		}

		this.onChange?.();
	}

	static get data() {
		return this.db.data;
	}

	// Changes only the given values of a section
	static update(section, values) {
		if (values === undefined) return;

		Object.assign(this.data[section], values);

		this.save();
	}

	// password
	static get password() {
		return this.data.password;
	}

	static set password(password) {
		if (!password) return;

		this.data.password = password;

		this.save();
	}

	// passwordEnabled
	static get passwordEnabled() {
		return this.data.password_enabled ?? true;
	}

	static set passwordEnabled(password_enabled) {
		if (password_enabled === undefined) return;

		this.data.password_enabled = password_enabled;

		this.save();
	}

	static isAuthorized(password) {
		// A hand-edited config may contain a number
		const expected = String(this.password ?? '');
		if (!this.passwordEnabled || !expected) return true;
		if (typeof password !== 'string') return false;

		return isSame(password, expected) || isSame(decodePassword(password), expected);
	}

	static isPlayerKey(key) {
		const expected = String(this.data.player.key ?? '');
		return Boolean(expected) && typeof key === 'string' && isSame(key, expected);
	}

	static renewStreamInfoKey() {
		this.update('stream_info', { key: randomBytes(24).toString('base64url') });
	}

	static isStreamInfoKey(key) {
		const expected = String(this.data.stream_info.key ?? '');
		return Boolean(expected) && typeof key === 'string' && isSame(key, expected);
	}

	// maxVideoQuality
	static get maxVideoQuality() {
		return this.data.max_video_quality;
	}

	static set maxVideoQuality(max_video_quality) {
		if (max_video_quality === undefined) return;

		this.data.max_video_quality = max_video_quality;

		this.save();
	}

	// useRandomPlaylist
	static get useRandomPlaylist() {
		return this.data.use_random_playlist;
	}

	static set useRandomPlaylist(use_random_playlist) {
		if (use_random_playlist === undefined) return;

		this.data.use_random_playlist = use_random_playlist;

		this.save();
	}

	// useEntireRandomPlaylist
	static get useEntireRandomPlaylist() {
		return this.data.use_entire_random_playlist;
	}

	static set useEntireRandomPlaylist(use_entire_random_playlist) {
		if (use_entire_random_playlist === undefined) return;

		this.data.use_entire_random_playlist = use_entire_random_playlist;

		this.save();
	}

	// prefetchQueueAmount
	static get prefetchQueueAmount() {
		return this.data.prefetch_queue_amount ?? 1;
	}

	static set prefetchQueueAmount(prefetch_queue_amount) {
		if (prefetch_queue_amount === undefined) return;

		this.data.prefetch_queue_amount = prefetch_queue_amount;

		this.save();
	}

	static get youtubePlaybackMode() {
		return this.data.youtube_playback_mode ?? 'stream';
	}

	static set youtubePlaybackMode(youtube_playback_mode) {
		if (youtube_playback_mode === undefined) return;

		this.data.youtube_playback_mode = youtube_playback_mode;

		this.save();
	}

	// localMediaFallback
	static get localMediaFallback() {
		return this.data.local_media_fallback ?? false;
	}

	static set localMediaFallback(local_media_fallback) {
		if (local_media_fallback === undefined) return;

		this.data.local_media_fallback = local_media_fallback;

		this.save();
	}

	// starPromptSeen
	static set starPromptSeen(star_prompt_seen) {
		if (star_prompt_seen === undefined) return;

		this.data.star_prompt_seen = star_prompt_seen;

		this.save();
	}

	// Configs from before 2.1.0 have no update_check block
	static get updateCheck() {
		this.data.update_check ??= { enabled: true, dismissed_version: '' };
		return this.data.update_check;
	}

	// updateCheckEnabled
	static get updateCheckEnabled() {
		return this.data.update_check?.enabled ?? true;
	}

	static set updateCheckEnabled(enabled) {
		if (enabled === undefined) return;

		this.updateCheck.enabled = enabled;

		this.save();
	}

	// updateCheckBeta
	static get updateCheckBeta() {
		return this.data.update_check?.beta ?? false;
	}

	static set updateCheckBeta(beta) {
		if (beta === undefined) return;

		this.updateCheck.beta = beta;

		this.save();
	}

	// dismissedUpdateVersion
	static get dismissedUpdateVersion() {
		return this.data.update_check?.dismissed_version ?? '';
	}

	static set dismissedUpdateVersion(version) {
		if (version === undefined) return;

		this.updateCheck.dismissed_version = version;

		this.save();
	}
}

export class ServerConfig {
	static get config() {
		return Config.data.server;
	}

	static get port() {
		return this.config.port;
	}
}

export class LocalMediaConfig {
	static get config() {
		return Config.data.local_media;
	}

	static save() {
		Config.save();
	}

	// localBasePaths
	static get localBasePaths() {
		return this.config.base_paths;
	}

	static set localBasePaths(base_paths) {
		if (base_paths === undefined) return;

		this.config.base_paths = base_paths;

		this.save();
	}
}

export class TwitchConfig {
	static get config() {
		return Config.data.twitch;
	}

	static save() {
		Config.save();
	}

	// isEnabled
	static get isEnabled() {
		return this.config.enabled;
	}

	static set isEnabled(enabled) {
		if (enabled === undefined) return;

		this.config.enabled = enabled;

		this.save();
	}

	// titleReplacement
	static get titleReplacement() {
		return this.config.title_replacement;
	}

	static set titleReplacement(title_replacement) {
		if (title_replacement === undefined) return;

		this.config.title_replacement = title_replacement;

		this.save();
	}

	// clientID
	static get clientID() {
		return this.config.client_id;
	}

	static set clientID(client_id) {
		if (client_id === undefined) return;

		this.config.client_id = client_id;

		this.save();
	}

	// clientSecret
	static get clientSecret() {
		return this.config.client_secret;
	}

	static set clientSecret(client_secret) {
		if (client_secret === undefined) return;

		this.config.client_secret = client_secret;

		this.save();
	}

	// accessToken
	static get accessToken() {
		return this.config.access_token;
	}

	static set accessToken(access_token) {
		if (access_token === undefined) return;

		this.config.access_token = access_token;

		this.save();
	}

	// refreshToken
	static get refreshToken() {
		return this.config.refresh_token;
	}

	static set refreshToken(refresh_token) {
		if (refresh_token === undefined) return;

		this.config.refresh_token = refresh_token;

		this.save();
	}

	// expiresAt
	static get expiresAt() {
		return this.config.expires_at;
	}

	static set expiresAt(expires_at) {
		if (expires_at === undefined) return;

		this.config.expires_at = expires_at;

		this.save();
	}

	// channelID
	static get channelID() {
		return this.config.channel_id;
	}

	static set channelID(channel_id) {
		if (channel_id === undefined) return;

		this.config.channel_id = channel_id;

		this.save();
	}

	// data - The data we get back from Twitch for the connected broadcaster
	static get data() {
		return this.config.data;
	}

	static set data(data) {
		if (data === undefined) return;

		this.config.data = data;

		this.save();
	}

	// appAccessToken
	static get appAccessToken() {
		return this.config.app_access_token;
	}

	static set appAccessToken(app_access_token) {
		if (app_access_token === undefined) return;

		this.config.app_access_token = app_access_token;

		this.save();
	}

	// appExpiresAt
	static get appExpiresAt() {
		return this.config.app_expires_at;
	}

	static set appExpiresAt(app_expires_at) {
		if (app_expires_at === undefined) return;

		this.config.app_expires_at = app_expires_at;

		this.save();
	}
}
export class YouTubeConfig {
	static getDefaultData() {
		return youtubeDefaults();
	}

	// Configs from before 2.2.0 have no youtube block
	static get config() {
		Config.data.youtube ??= this.getDefaultData();
		return Config.data.youtube;
	}

	static set(key, value) {
		if (value === undefined) return;

		this.config[key] = value;

		Config.save();
	}

	static get isEnabled() { return this.config.enabled; }
	static set isEnabled(value) { this.set('enabled', value); }

	static get titleReplacement() { return this.config.title_replacement; }
	static set titleReplacement(value) { this.set('title_replacement', value); }

	static get clientID() { return this.config.client_id; }
	static set clientID(value) { this.set('client_id', value); }

	static get clientSecret() { return this.config.client_secret; }
	static set clientSecret(value) { this.set('client_secret', value); }

	static get accessToken() { return this.config.access_token; }
	static set accessToken(value) { this.set('access_token', value); }

	static get refreshToken() { return this.config.refresh_token; }
	static set refreshToken(value) { this.set('refresh_token', value); }

	static get expiresAt() { return this.config.expires_at; }
	static set expiresAt(value) { this.set('expires_at', value); }

	static get channel() { return this.config.channel; }
	static set channel(value) { this.set('channel', value); }
}
