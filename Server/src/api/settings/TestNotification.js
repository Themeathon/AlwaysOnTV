import Joi from 'joi';

import Notifier, { DISCORD_ID_PATTERN, WEBHOOK_PATTERN } from '#utils/Notifier.js';

import AbstractEndpoint from '../AbstractEndpoint.js';

class TestNotification extends AbstractEndpoint {
	setup() {
		this.add(this.testNotification);
	}

	getSchema() {
		return Joi.object({
			body: Joi.object({
				discord_webhook_url: Joi.string().pattern(WEBHOOK_PATTERN, 'Discord webhook URL').required(),
				ping: Joi.object({
					type: Joi.string().valid('user', 'role').required(),
					id: Joi.string().pattern(DISCORD_ID_PATTERN, 'Discord ID').required(),
				}),
			}),
		});
	}

	async testNotification(ctx, next) {
		try {
			const { discord_webhook_url, ping } = ctx.request.body;
			await Notifier.post(discord_webhook_url, {
				title: '👋 Test message',
				description: 'AlwaysOnTV can reach this channel.',
				color: 0x1e88e5,
			}, ping);
			return super.success(ctx, next, {});
		} catch (error) {
			return super.error(ctx, error);
		}
	}
}

export default new TestNotification().middlewares();
