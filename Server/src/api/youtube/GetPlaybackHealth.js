import AbstractEndpoint from '../AbstractEndpoint.js';

import { getCookieStatus } from '#utils/ytdl/Cookies.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';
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
		});
	}
}

export default new GetPlaybackHealth().middlewares();
