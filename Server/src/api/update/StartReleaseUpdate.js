import AbstractEndpoint from '../AbstractEndpoint.js';

import ReleaseUpdater from '#utils/ReleaseUpdater.js';

class StartReleaseUpdate extends AbstractEndpoint {
	setup () {
		this.add(this.startReleaseUpdate);
	}

	async startReleaseUpdate (ctx, next) {
		try {
			ReleaseUpdater.start();
			return super.success(ctx, next, ReleaseUpdater.status);
		}
		catch (error) {
			return super.error(ctx, error, 409);
		}
	}
}

export default new StartReleaseUpdate().middlewares();
