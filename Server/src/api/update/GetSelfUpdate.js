import SelfUpdater from '#utils/SelfUpdater.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class GetSelfUpdate extends AbstractEndpoint {
	setup() {
		this.add(this.getSelfUpdate);
	}

	async getSelfUpdate(ctx, next) {
		return super.success(ctx, next, SelfUpdater.status);
	}
}

export default new GetSelfUpdate().middlewares();
