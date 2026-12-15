import AbstractEndpoint from '../AbstractEndpoint.js';

import SelfUpdater from '#utils/SelfUpdater.js';

class StartSelfUpdate extends AbstractEndpoint {
	setup () {
		this.add(this.startSelfUpdate);
	}

	async startSelfUpdate (ctx, next) {
		try {
			SelfUpdater.start();
			return super.success(ctx, next, SelfUpdater.status);
		}
		catch (error) {
			return super.error(ctx, error, 409);
		}
	}
}

export default new StartSelfUpdate().middlewares();
