import AbstractRouter from '../AbstractRouter.js';
import checkPassword from '../PasswordMiddleware.js';

import AuthCallback from './AuthCallback.js';
import ConnectTwitch from './ConnectTwitch.js';
import ConnectYouTube from './ConnectYouTube.js';
import TestAuth from './TestAuth.js';

class GameRouter extends AbstractRouter {
	constructor () {
		super({ prefix: '/auth' });
	}

	setupRouter (router) {
		super.setupRouter(router);

		router.post('/', ...TestAuth);
		router.get('/connect/twitch', checkPassword, ...ConnectTwitch);
		router.get('/connect/twitch/callback', checkPassword, ...AuthCallback('twitch'));
		router.get('/connect/youtube', checkPassword, ...ConnectYouTube);
		router.get('/connect/youtube/callback', checkPassword, ...AuthCallback('youtube'));
	}
}

export default Router => new GameRouter().getRouter(Router);