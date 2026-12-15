import AbstractRouter from '../AbstractRouter.js';
import checkPassword from '../PasswordMiddleware.js';
import GetMPDFromYouTube from './GetMPDFromYouTube.js';
import GetPlaylistFromYouTube from './GetPlaylistFromYouTube.js';
import GetProxiedStreamType from './GetProxiedStreamType.js';
import GetSourceFromYouTube from './GetSourceFromYouTube.js';
import GetVideoFromYouTube from './GetVideoFromYouTube.js';
import GetPlaybackHealth from './GetPlaybackHealth.js';
import GetCookies from './GetCookies.js';
import UpdateCookies from './UpdateCookies.js';
import DeleteCookies from './DeleteCookies.js';
import GetYtDlp from './GetYtDlp.js';
import UpdateYtDlp from './UpdateYtDlp.js';

class YouTubeRouter extends AbstractRouter {
	constructor () {
		super({ prefix: '/api/youtube' });
	}

	setupRouter (router) {
		super.setupRouter(router);

		router.post('/get-video', checkPassword, ...GetVideoFromYouTube);
		router.post('/get-playlist', checkPassword, ...GetPlaylistFromYouTube);

		router.get('/health', checkPassword, ...GetPlaybackHealth);
		router.get('/cookies', checkPassword, ...GetCookies);
		router.put('/cookies', checkPassword, ...UpdateCookies);
		router.delete('/cookies', checkPassword, ...DeleteCookies);
		router.get('/yt-dlp', checkPassword, ...GetYtDlp);
		router.post('/yt-dlp/update', checkPassword, ...UpdateYtDlp);

		router.get('/get-source', ...GetSourceFromYouTube);
		router.get('/get-mpd', ...GetMPDFromYouTube);
		router.get('/:videoId/:formatId', ...GetProxiedStreamType);
	}
}

export default Router => new YouTubeRouter().getRouter(Router);