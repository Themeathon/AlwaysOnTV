import Joi from 'joi';

import AbstractEndpoint from '../AbstractEndpoint.js';

import { getCookieStatus, writeCookies } from '#utils/ytdl/Cookies.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';

class UpdateCookies extends AbstractEndpoint {
	setup () {
		this.add(this.updateCookies);
	}

	getSchema () {
		return Joi.object({
			body: Joi.object({
				content: Joi.string().max(1024 * 1024).required(),
			}),
		});
	}

	async updateCookies (ctx, next) {
		try {
			writeCookies(ctx.request.body.content);
			PlaybackHealth.reset();

			return super.success(ctx, next, getCookieStatus());
		}
		catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new UpdateCookies().middlewares();
