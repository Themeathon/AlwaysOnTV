import Joi from 'joi';

import Config, { LocalMediaConfig, TwitchConfig, YouTubeConfig } from '#utils/Config.js';
import { CLOCK_FORMATS, DATE_FORMATS } from '#utils/Formats.js';
import { DISCORD_ID_PATTERN, WEBHOOK_PATTERN } from '#utils/Notifier.js';
import UpdateChecker from '#utils/UpdateChecker.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class UpdateSettings extends AbstractEndpoint {
	setup() {
		this.add(this.updateSettings);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				twitch_enabled: Joi.bool(),
				client_id: Joi.string().allow(null, ''),
				client_secret: Joi.string().allow(null, ''),
				title_replacement: Joi.string(),
				youtube_enabled: Joi.bool(),
				youtube_client_id: Joi.string().allow(null, ''),
				youtube_client_secret: Joi.string().allow(null, ''),
				youtube_title_replacement: Joi.string().max(100),
				use_random_playlist: Joi.bool(),
				use_entire_random_playlist: Joi.bool(),
				max_video_quality: Joi.number().valid(360, 480, 720, 1080, 1440, 2160),
				prefetch_queue_amount: Joi.number().integer().min(1).max(10),
				youtube_playback_mode: Joi.string().valid('stream', 'download'),
				local_media_fallback: Joi.bool(),
				star_prompt_seen: Joi.bool(),
				formats: Joi.object({
					date: Joi.string().valid(...DATE_FORMATS),
					clock: Joi.string().valid(...CLOCK_FORMATS),
					week_start: Joi.number().valid(0, 1, 6),
				}).unknown(false),
				local_base_paths: Joi.array().items(Joi.string().allow('')).optional(),
				obs: Joi.object({
					restart_enabled: Joi.bool(),
					restart_minutes: Joi.number().integer().min(0).max(7 * 24 * 60),
					restart_pause_seconds: Joi.number().integer().min(10).max(600),
					restart_wait_enabled: Joi.bool(),
					restart_max_wait_minutes: Joi.number().integer().min(1).max(24 * 60),
					auto_start_enabled: Joi.bool(),
					fallback_enabled: Joi.bool(),
					fallback_scene: Joi.string().allow(''),
					auto_resolve_enabled: Joi.bool(),
				}).unknown(false),
				notifications: Joi.object({
					discord_enabled: Joi.bool(),
					discord_webhook_url: Joi.string().pattern(WEBHOOK_PATTERN, 'Discord webhook URL').allow(''),
					ping_enabled: Joi.bool(),
					ping_type: Joi.string().valid('user', 'role'),
					ping_id: Joi.string().pattern(DISCORD_ID_PATTERN, 'Discord ID').allow(''),
					ping_fallback: Joi.bool(),
					ping_stream: Joi.bool(),
					ping_youtube: Joi.bool(),
					ping_update: Joi.bool(),
					fallback: Joi.bool(),
					stream: Joi.bool(),
					youtube: Joi.bool(),
					update: Joi.bool(),
				}).unknown(false),
				stream_info: Joi.object({
					files_enabled: Joi.bool(),
					web_enabled: Joi.bool(),
					schedule_enabled: Joi.bool(),
					template: Joi.string().max(300).allow(''),
				}).unknown(false),
				password_enabled: Joi.bool(),
				password: Joi.string().min(1),
				update_check_enabled: Joi.bool(),
				update_check_beta: Joi.bool(),
			}).or(
				'twitch_enabled',
				'client_id',
				'client_secret',
				'title_replacement',
				'youtube_enabled',
				'youtube_client_id',
				'youtube_client_secret',
				'youtube_title_replacement',
				'use_random_playlist',
				'use_entire_random_playlist',
				'max_video_quality',
				'prefetch_queue_amount',
				'youtube_playback_mode',
				'local_media_fallback',
				'star_prompt_seen',
				'formats',
				'local_base_paths',
				'obs',
				'notifications',
				'stream_info',
				'password_enabled',
				'password',
				'update_check_enabled',
				'update_check_beta',
			).strict(), // The body is stored as sent, so "false" must not pass as a boolean
		});
	}

	async updateSettings(ctx, next) {
		try {
			const {
				twitch_enabled,
				client_id,
				client_secret,
				title_replacement,
				youtube_enabled,
				youtube_client_id,
				youtube_client_secret,
				youtube_title_replacement,
				use_random_playlist,
				use_entire_random_playlist,
				max_video_quality,
				prefetch_queue_amount,
				youtube_playback_mode,
				local_media_fallback,
				star_prompt_seen,
				formats,
				local_base_paths,
				obs,
				notifications,
				stream_info,
				password_enabled,
				password,
				update_check_enabled,
				update_check_beta,
			} = ctx.request.body;

			const updateCheckChanged = (update_check_enabled === true && !Config.updateCheckEnabled) ||
				(update_check_beta !== undefined && update_check_beta !== Config.updateCheckBeta);

			TwitchConfig.isEnabled = twitch_enabled;
			TwitchConfig.titleReplacement = title_replacement;
			TwitchConfig.clientID = client_id;
			TwitchConfig.clientSecret = client_secret;

			YouTubeConfig.isEnabled = youtube_enabled;
			YouTubeConfig.titleReplacement = youtube_title_replacement;
			YouTubeConfig.clientID = youtube_client_id;
			YouTubeConfig.clientSecret = youtube_client_secret;

			Config.useRandomPlaylist = use_random_playlist;
			Config.useEntireRandomPlaylist = use_entire_random_playlist;
			Config.maxVideoQuality = max_video_quality;
			Config.prefetchQueueAmount = prefetch_queue_amount;
			Config.youtubePlaybackMode = youtube_playback_mode;
			Config.localMediaFallback = local_media_fallback;
			Config.starPromptSeen = star_prompt_seen;
			LocalMediaConfig.localBasePaths = local_base_paths;
			Config.update('formats', formats);
			Config.update('obs', obs);
			Config.update('notifications', notifications);
			Config.update('stream_info', stream_info);
			if (stream_info?.web_enabled && !Config.data.stream_info.key) Config.renewStreamInfoKey();
			Config.updateCheckEnabled = update_check_enabled;
			Config.updateCheckBeta = update_check_beta;

			if (updateCheckChanged) await UpdateChecker.check();

			// Last, because this disconnects the sockets: the browser that sent this must get the
			// response and save the new password before its socket reconnects
			Config.password = password;
			Config.passwordEnabled = password_enabled;

			return super.success(ctx, next, {
				updated: {
					twitch_enabled,
					client_id,
					client_secret,
					title_replacement,
					youtube_enabled,
					youtube_title_replacement,
					use_random_playlist,
					use_entire_random_playlist,
					max_video_quality,
					prefetch_queue_amount,
					youtube_playback_mode,
					local_media_fallback,
					star_prompt_seen,
					formats,
					local_base_paths,
					obs,
					password_enabled,
					password_changed: Boolean(password),
					update_check_enabled,
					update_check_beta,
				},
			});
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new UpdateSettings().middlewares();
