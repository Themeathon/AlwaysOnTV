import ScheduleExport from '#utils/ScheduleExport.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class GetSchedule extends AbstractEndpoint {
	setup() {
		this.add(this.getSchedule);
	}

	// The same as schedule.json, brought up to date first
	async getSchedule(ctx) {
		try {
			const schedule = await ScheduleExport.run();
			// Without the switch no random videos are planned, so there is no schedule to show
			if (!schedule) return super.error(ctx, 'The schedule is turned off. Turn it on under Settings > Stream Info.', 404);

			ctx.body = schedule;
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new GetSchedule().middlewares();
