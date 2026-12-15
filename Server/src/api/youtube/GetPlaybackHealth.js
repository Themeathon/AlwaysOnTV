import AbstractEndpoint from '../AbstractEndpoint.js';

import { getCookieStatus } from '#utils/ytdl/Cookies.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';
import Config from '#utils/Config.js';
import VideoDatabase from '#db/VideoDatabase.js';
import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

class GetPlaybackHealth extends AbstractEndpoint {
	setup () {
		this.add(this.getPlaybackHealth);
	}

	async getPlaybackHealth (ctx, next) {
		return super.success(ctx, next, {
			playback: PlaybackHealth.toJSON(),
			cookies: getCookieStatus().state,
			ytdlp_source: YtDlpBinary.source,
			local_media_fallback: Config.localMediaFallback && await VideoDatabase.countLocalVideos() > 0,
		});
	}
}

export default new GetPlaybackHealth().middlewares();
