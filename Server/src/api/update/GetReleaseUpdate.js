import ReleaseUpdater from '#utils/ReleaseUpdater.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class GetReleaseUpdate extends AbstractEndpoint {
	setup() {
		this.add(this.getReleaseUpdate);
	}

	async getReleaseUpdate(ctx, next) {
		return super.success(ctx, next, ReleaseUpdater.status);
	}
}

export default new GetReleaseUpdate().middlewares();
