import AbstractEndpoint from '../AbstractEndpoint.js';

import { deleteCookies, getCookieStatus } from '#utils/ytdl/Cookies.js';

class DeleteCookies extends AbstractEndpoint {
	setup () {
		this.add(this.deleteCookies);
	}

	async deleteCookies (ctx, next) {
		deleteCookies();

		return super.success(ctx, next, getCookieStatus());
	}
}

export default new DeleteCookies().middlewares();
