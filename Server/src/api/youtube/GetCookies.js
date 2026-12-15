import AbstractEndpoint from '../AbstractEndpoint.js';

import { getCookieStatus } from '#utils/ytdl/Cookies.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';

class GetCookies extends AbstractEndpoint {
	setup () {
		this.add(this.getCookies);
	}

	async getCookies (ctx, next) {
		return super.success(ctx, next, {
			...getCookieStatus(),
			rejected: PlaybackHealth.botCheck?.with_cookies ?? false,
		});
	}
}

export default new GetCookies().middlewares();
