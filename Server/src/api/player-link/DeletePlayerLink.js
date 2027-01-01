import Config from '#utils/Config.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class DeletePlayerLink extends AbstractEndpoint {
	setup() {
		this.add(this.deletePlayerLink);
	}

	async deletePlayerLink(ctx, next) {
		Config.update('player', { key: '' });

		return super.success(ctx, next, { key: '' });
	}
}

export default new DeletePlayerLink().middlewares();
