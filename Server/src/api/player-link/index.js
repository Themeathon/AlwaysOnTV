import AbstractRouter from '../AbstractRouter.js';
import checkPassword from '../PasswordMiddleware.js';
import CreatePlayerLink from './CreatePlayerLink.js';
import DeletePlayerLink from './DeletePlayerLink.js';

class PlayerLinkRouter extends AbstractRouter {
	constructor() {
		super({ prefix: '/api/player-link' });
	}

	setupRouter(router) {
		super.setupRouter(router);

		router.use(checkPassword);

		router.post('/', ...CreatePlayerLink);
		router.delete('/', ...DeletePlayerLink);
	}
}

export default Router => new PlayerLinkRouter().getRouter(Router);
