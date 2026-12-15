import { URL } from 'node:url';

import AbstractEndpoint from '../AbstractEndpoint.js';
import { createState, getRedirectURI } from './OAuthState.js';
import { TwitchConfig } from '#utils/Config.js';
import Twitch, { TWITCH_CREDENTIALS_MISSING } from '#utils/Twitch.js';

const SCOPES = ['user_read', 'channel:manage:broadcast'];

class ConnectTwitch extends AbstractEndpoint {
	setup () {
		this.add(this.connectTwitch);
	}

	async connectTwitch (ctx) {
		if (!Twitch.hasAppCredentials())
			return super.error(ctx, TWITCH_CREDENTIALS_MISSING, 412);

		const url = new URL('https://id.twitch.tv/oauth2/authorize');
		url.searchParams.set('response_type', 'code');
		url.searchParams.set('client_id', TwitchConfig.clientID);
		url.searchParams.set('redirect_uri', getRedirectURI(ctx, 'twitch'));
		url.searchParams.set('scope', SCOPES.join(' '));
		url.searchParams.set('state', createState('twitch'));

		ctx.redirect(url.href);
	}
}

export default new ConnectTwitch().middlewares();
