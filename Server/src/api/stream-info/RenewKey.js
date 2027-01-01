import Config from '#utils/Config.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class RenewKey extends AbstractEndpoint {
	setup() {
		this.add(this.renewKey);
	}

	async renewKey(ctx, next) {
		Config.renewStreamInfoKey();

		return super.success(ctx, next, { key: Config.data.stream_info.key });
	}
}

export default new RenewKey().middlewares();
