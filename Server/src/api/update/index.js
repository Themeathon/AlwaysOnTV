import AbstractRouter from '../AbstractRouter.js';
import checkPassword from '../PasswordMiddleware.js';

import GetUpdate from './GetUpdate.js';
import DismissUpdate from './DismissUpdate.js';
import GetSelfUpdate from './GetSelfUpdate.js';
import StartSelfUpdate from './StartSelfUpdate.js';
import GetReleaseUpdate from './GetReleaseUpdate.js';
import StartReleaseUpdate from './StartReleaseUpdate.js';

class UpdateRouter extends AbstractRouter {
	constructor () {
		super({ prefix: '/api/update' });
	}

	setupRouter (router) {
		super.setupRouter(router);

		router.use(checkPassword);

		router.get('/', ...GetUpdate);
		router.post('/dismiss', ...DismissUpdate);
		router.get('/self', ...GetSelfUpdate);
		router.post('/self', ...StartSelfUpdate);
		router.get('/release', ...GetReleaseUpdate);
		router.post('/release', ...StartReleaseUpdate);
	}
}

export default Router => new UpdateRouter().getRouter(Router);
