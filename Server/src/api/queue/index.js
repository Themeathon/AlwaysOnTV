import AbstractRouter from '../AbstractRouter.js';
import checkPassword, { checkPlayer } from '../PasswordMiddleware.js';
import AddPlaylistToQueue from './AddPlaylistToQueue.js';
import AddRandomPlaylistToQueue from './AddRandomPlaylistToQueue.js';
import AddRandomVideosToQueue from './AddRandomVideosToQueue.js';
import AddVideoToQueue from './AddVideoToQueue.js';
import ClearQueue from './ClearQueue.js';
import DeleteVideoFromQueue from './DeleteVideoFromQueue.js';
import GetCurrentVideo from './GetCurrentVideo.js';
import GetFallbackVideo from './GetFallbackVideo.js';
import GetNextVideo from './GetNextVideo.js';
import GetQueue from './GetQueue.js';
import UpdateQueue from './UpdateQueue.js';

class QueueRouter extends AbstractRouter {
	constructor() {
		super({ prefix: '/api/queue' });
	}

	setupRouter(router) {
		super.setupRouter(router);

		// Not router.use: endpoints call next(), so it would also run after the player routes and refuse them
		router.get('/', checkPassword, ...GetQueue);
		router.post('/', checkPassword, ...UpdateQueue);
		router.delete('/', checkPassword, ...ClearQueue);
		router.delete('/:index', checkPassword, ...DeleteVideoFromQueue);

		router.put('/video', checkPassword, ...AddVideoToQueue);
		router.put('/playlist', checkPassword, ...AddPlaylistToQueue);
		router.put('/random', checkPassword, ...AddRandomVideosToQueue);
		router.put('/randomPlaylist', checkPassword, ...AddRandomPlaylistToQueue);

		router.get('/current', checkPlayer, ...GetCurrentVideo);
		router.get('/fallback', checkPlayer, ...GetFallbackVideo);
		router.post('/next', checkPlayer, ...GetNextVideo);
	}
}

export default Router => new QueueRouter().getRouter(Router);
