import { randomBytes } from 'node:crypto';

import Config from '#utils/Config.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

// There is only one key, so a new one replaces the old one
class CreatePlayerLink extends AbstractEndpoint {
	setup() {
		this.add(this.createPlayerLink);
	}

	async createPlayerLink(ctx, next) {
		const key = randomBytes(24).toString('base64url');
		Config.update('player', { key });

		return super.success(ctx, next, { key });
	}
}

export default new CreatePlayerLink().middlewares();
