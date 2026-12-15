import { URL } from 'node:url';

import AbstractEndpoint from '../AbstractEndpoint.js';
import { createState, getRedirectURI } from './OAuthState.js';
import { YouTubeConfig } from '#utils/Config.js';
import YouTube, { YOUTUBE_SCOPE } from '#utils/YouTube.js';

class ConnectYouTube extends AbstractEndpoint {
	setup () {
		this.add(this.connectYouTube);
	}

	async connectYouTube (ctx) {
		if (!YouTube.hasAppCredentials())
			return super.error(ctx, 'Set your YouTube Client ID and Client Secret in Settings first.', 412);

		const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
		url.searchParams.set('response_type', 'code');
		url.searchParams.set('client_id', YouTubeConfig.clientID);
		url.searchParams.set('redirect_uri', getRedirectURI(ctx, 'youtube'));
		url.searchParams.set('scope', YOUTUBE_SCOPE);
		url.searchParams.set('state', createState('youtube'));
		// offline + consent: Google only hands out a refresh token this way, and only on the consent screen
		url.searchParams.set('access_type', 'offline');
		url.searchParams.set('prompt', 'consent');

		ctx.redirect(url.href);
	}
}

export default new ConnectYouTube().middlewares();
