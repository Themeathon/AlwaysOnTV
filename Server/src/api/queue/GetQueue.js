import RandomPlan from '../../queue/RandomPlan.js';
import VideoQueue from '../../queue/VideoQueue.js';
import AbstractEndpoint from '../AbstractEndpoint.js';

class GetQueue extends AbstractEndpoint {
	setup() {
		this.add(this.getQueue);
	}

	async getQueue(ctx, next) {
		try {
			return super.success(ctx, next, {
				...VideoQueue.getData(),
				...(RandomPlan.mode && { planned: await RandomPlan.getPreview() }),
			});
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new GetQueue().middlewares();
