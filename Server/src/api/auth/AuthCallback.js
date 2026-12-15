import AbstractEndpoint from '../AbstractEndpoint.js';
import { consumeState, getRedirectURI } from './OAuthState.js';

import Twitch from '#utils/Twitch.js';
import YouTube from '#utils/YouTube.js';
import pino from '#utils/Pino.js';

const SERVICES = {
	twitch: { name: 'Twitch', connect: (code, redirectURI) => Twitch.connectWithCode(code, redirectURI) },
	youtube: { name: 'YouTube', connect: (code, redirectURI) => YouTube.connectWithCode(code, redirectURI) },
};

class AuthCallback extends AbstractEndpoint {
	constructor (service) {
		super();
		this.service = service;
	}

	setup () {
		this.add(this.authCallback);
	}

	async authCallback (ctx, next) {
		const { code, state, error, error_description } = ctx.query;
		const { name, connect } = SERVICES[this.service];

		let data;

		if (error) {
			data = {
				status: 400,
				message: error_description || error,
			};
		}
		else if (!code || !state || !consumeState(state, this.service)) {
			data = {
				status: 400,
				message: `The ${name} login expired or is invalid, please try again`,
			};
		}
		else {
			try {
				await connect(code, getRedirectURI(ctx, this.service));

				data = {
					status: 200,
					message: `Successfully authenticated and updated ${name} information`,
				};
			}
			catch (err) {
				pino.error('Error in AuthCallback.authCallback');
				pino.error(err);

				data = {
					status: err.response?.statusCode || 500,
					message: `There was an error trying to authenticate with ${name}`,
				};
			}
		}

		ctx.set('Content-Security-Policy', 'default-src *; style-src \'self\' http://* \'unsafe-inline\'; script-src \'self\' http://* \'unsafe-inline\' \'unsafe-eval\'');
		ctx.type = 'text/html';

		ctx.body = `
		<html>
			<head>
				<script>
					window.opener.postMessage(${JSON.stringify(data).replace(/</g, '\\u003c')}, '*');
				</script>
			</head>
			<body></body>
		</html>
		`;

		return next();
	}
}

export default service => new AuthCallback(service).middlewares();
