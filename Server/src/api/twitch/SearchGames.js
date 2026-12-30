import Joi from 'joi';

import Twitch, { TWITCH_CREDENTIALS_MISSING } from '#utils/Twitch.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

// search/categories returns a fixed 52x72 URL, helix/games a {width}x{height} template
export const boxArt = url => url.replace('{width}x{height}', '500x700').replace(/-\d+x\d+(\.\w+)$/, '-500x700$1');

class SearchGames extends AbstractEndpoint {
	setup() {
		this.add(this.searchGames);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				name: Joi.string().required(),
			}),
		});
	}

	async searchGames(ctx, next) {
		if (!Twitch.hasAppCredentials()) {return super.error(ctx, TWITCH_CREDENTIALS_MISSING, 412);}

		try {
			const { name } = ctx.request.body;
			const idSearch = name.match(/^id=(\d+)$/i);

			const categories = idSearch
				? await Twitch.getGamesByTwitchID(idSearch[1])
				: await Twitch.searchCategories(name);

			// Twitch ranks "Music Construction Set" above the category "Music"; sort() is stable, so ties keep Twitch's order
			const query = name.toLowerCase();
			const rank = category => category.name.toLowerCase() === query ? 0 : category.name.toLowerCase().startsWith(query) ? 1 : 2;
			categories.sort((a, b) => rank(a) - rank(b));

			return super.success(ctx, next, categories.map(({ id, name: gameName, box_art_url }) => ({ id, name: gameName, box_art_url: boxArt(box_art_url) })));
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new SearchGames().middlewares();
