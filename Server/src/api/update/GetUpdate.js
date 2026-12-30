import AbstractEndpoint from '../AbstractEndpoint.js';

import UpdateChecker from '#utils/UpdateChecker.js';

class GetUpdate extends AbstractEndpoint {
	setup () {
		this.add(this.getUpdate);
	}

	async getUpdate (ctx, next) {
		const eligibility = UpdateChecker.getAutoUpdateEligibility();

		return super.success(ctx, next, {
			current_version: UpdateChecker.currentVersion,
			install_type: UpdateChecker.installType,
			update_available: UpdateChecker.updateAvailable,
			latest_version: UpdateChecker.latestRelease?.version ?? null,
			url: UpdateChecker.latestRelease?.url ?? null,
			can_auto_update: eligibility.can_auto_update,
			auto_update_blocked_reason: eligibility.reason,
		});
	}
}

export default new GetUpdate().middlewares();
