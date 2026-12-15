import AbstractEndpoint from '../AbstractEndpoint.js';

import pino from '#utils/Pino.js';
import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';
import YtDlpBinary from '#utils/ytdl/YtDlpBinary.js';

class UpdateYtDlp extends AbstractEndpoint {
	setup () {
		this.add(this.updateYtDlp);
	}

	async updateYtDlp (ctx, next) {
		try {
			await YtDlpBinary.ensureLatest();
			PlaybackHealth.reset();

			return super.success(ctx, next, await YtDlpBinary.info());
		}
		catch (error) {
			pino.error({ err: error }, 'Error in UpdateYtDlp.updateYtDlp');
			return super.error(ctx, error, 500);
		}
	}
}

export default new UpdateYtDlp().middlewares();
