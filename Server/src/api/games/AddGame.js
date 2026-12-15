import Joi from 'joi';

import AbstractEndpoint from '../AbstractEndpoint.js';
import GameDatabase from '#db/GameDatabase.js';
import Twitch, { TWITCH_CREDENTIALS_MISSING } from '#utils/Twitch.js';
import { boxArt } from '../twitch/SearchGames.js';

class AddGame extends AbstractEndpoint {
	setup () {
		this.add(this.checkGame);
		this.add(this.addGame);
	}

	getSchema () {
		return Joi.object({
			body: Joi.object({
				twitchGameId: Joi.string().pattern(/^\d+$/).required(),
			}),
		});
	}

	async checkGame (ctx, next) {
		const { twitchGameId } = ctx.request.body;

		if (!Twitch.hasAppCredentials())
			return super.error(ctx, TWITCH_CREDENTIALS_MISSING, 412);

		const [twitchGame] = await Twitch.getGamesByTwitchID(twitchGameId);

		if (!twitchGame) {
			return super.error(ctx, `Couldn't find a Twitch category with ID ${twitchGameId}.`);
		}

		const game = await GameDatabase.getByID(twitchGame.id);
		if (game) {
			return super.error(ctx, `Game with ID ${twitchGame.id} already exists.`);
		}

		ctx.game = twitchGame;

		return next();
	}

	async addGame (ctx, next) {
		try {
			const { id, name, box_art_url } = ctx.game;

			return super.success(ctx, next, await GameDatabase.createGame(id, name, boxArt(box_art_url)));
		}
		catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new AddGame().middlewares();