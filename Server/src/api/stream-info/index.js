import Config from '#utils/Config.js';

import AbstractRouter from '../AbstractRouter.js';
import checkPassword from '../PasswordMiddleware.js';
import GetSchedule from './GetSchedule.js';
import GetStreamInfo from './GetStreamInfo.js';
import RenewKey from './RenewKey.js';

// Bots and overlays can only send a key in the address. It is needed even without a password, since any website may read the answer.
async function checkKey(ctx, next) {
	ctx.set('Access-Control-Allow-Origin', '*');

	const { web_enabled } = Config.data.stream_info;
	if (web_enabled && Config.isStreamInfoKey(ctx.query.key)) return next();

	ctx.status = web_enabled ? 401 : 404;
	ctx.body = {
		status: 'error',
		message: web_enabled
			? 'This address is not valid. Copy a new one from Settings > Stream Info.'
			: 'The web address is turned off. Turn it on under Settings > Stream Info.',
	};
}

class StreamInfoRouter extends AbstractRouter {
	constructor() {
		super({ prefix: '/api/stream-info' });
	}

	setupRouter(router) {
		super.setupRouter(router);

		router.get('/', checkKey, ...GetStreamInfo);
		router.get('/schedule', checkKey, ...GetSchedule);
		router.get('/:name', checkKey, ...GetStreamInfo);

		router.post('/key', checkPassword, ...RenewKey);
	}
}

export default Router => new StreamInfoRouter().getRouter(Router);
