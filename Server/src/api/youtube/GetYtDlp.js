import AbstractEndpoint from '../AbstractEndpoint.js';

import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

class GetYtDlp extends AbstractEndpoint {
	setup () {
		this.add(this.getYtDlp);
	}

	async getYtDlp (ctx, next) {
		return super.success(ctx, next, await YtDlpBinary.info());
	}
}

export default new GetYtDlp().middlewares();
