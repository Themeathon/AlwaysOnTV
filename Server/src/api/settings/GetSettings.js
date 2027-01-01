import VideoDatabase from '#db/VideoDatabase.js';
import Config, { YouTubeConfig } from '#utils/Config.js';
import { PATHS } from '#utils/Paths.js';
import { SCHEDULE_PATH } from '#utils/ScheduleExport.js';
import UpdateChecker from '#utils/UpdateChecker.js';
import YouTube from '#utils/YouTube.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

// OAuth tokens stay on the server; the web interface never needs them
const TOKEN_KEYS = new Set(['access_token', 'refresh_token', 'app_access_token']);
const withoutTokens = data => Object.fromEntries(Object.entries(data).filter(([key]) => !TOKEN_KEYS.has(key)));

class GetSettings extends AbstractEndpoint {
	setup() {
		this.add(this.getSettings);
	}

	async getSettings(ctx, next) {
		const { password, twitch, youtube, ...settings } = Config.data;

		const youtubeData = youtube ?? YouTubeConfig.config;

		return super.success(ctx, next, {
			...settings,
			twitch: { ...withoutTokens(twitch), connected: Boolean(twitch.refresh_token) },
			youtube: { ...withoutTokens(youtubeData), connected: Boolean(youtubeData.refresh_token), last_error: YouTube.lastError },
			password_enabled: Config.passwordEnabled,
			password_set: Boolean(password),
			update_check_enabled: Config.updateCheckEnabled,
			update_check_beta: Config.updateCheckBeta,
			version: UpdateChecker.currentVersion,
			stream_info_folder: PATHS.streamInfoDir,
			schedule_path: SCHEDULE_PATH,
			local_video_count: await VideoDatabase.countLocalVideos(),
		});
	}
}

export default new GetSettings().middlewares();
