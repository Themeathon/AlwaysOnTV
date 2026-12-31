import { URLSearchParams } from 'node:url';

import got from 'got';

import { TwitchConfig } from '#utils/Config.js';
import Utils from '#utils/index.js';
import pino from '#utils/Pino.js';

// A request that hangs must not hold up the title updates behind it
const TIMEOUT = { request: 15_000 };

export const TWITCH_CREDENTIALS_MISSING = 'Searching and adding games requires the Twitch integration. Set your Twitch Client ID and Client Secret in Settings.';

// Expiry dates are ISO strings; luxon saved them with an offset, which Instant also reads.
// A fresh config holds 0 there, and anything unreadable counts as expired so the token is renewed.
function isStillValid(expiresAt) {
	try {
		return Temporal.Instant.compare(Temporal.Now.instant(), Temporal.Instant.from(expiresAt)) < 0;
	} catch {
		return false;
	}
}

class Twitch {
	renewingAccessToken = null;
	renewingAppAccessToken = null;

	// Twitch can revoke a token long before its expiry date, for example when the client secret changes
	async withToken(getToken, send) {
		try {
			return await send(await getToken());
		} catch (error) {
			if (error.response?.statusCode !== 401) throw error;

			pino.info('Twitch rejected the saved token, renewing it...');
			return send(await getToken(true));
		}
	}

	async getTwitchInfo(access_token) {
		try {
			const client_id = this.getClientID();

			access_token = access_token || await this.getAccessToken();

			const json = await Utils.getAsJSON('https://api.twitch.tv/helix/users', {
				headers: {
					'Authorization': `Bearer ${access_token}`,
					'Client-ID': client_id,
				},
				timeout: TIMEOUT,
			});

			return json?.data?.[0];
		} catch (error) {
			pino.error('Error in Twitch.getTwitchInfo');
			pino.error(error);
			throw error;
		}
	}

	getBroadcasterID() {
		return TwitchConfig.data?.id;
	}

	getClientID() {
		return TwitchConfig.clientID;
	}

	hasAppCredentials() {
		return Boolean(TwitchConfig.clientID && TwitchConfig.clientSecret);
	}

	updateTokens(access_token, refresh_token, expires_in) {
		const expires_at = Temporal.Now.instant().add({ seconds: expires_in });

		TwitchConfig.accessToken = access_token;
		TwitchConfig.refreshToken = refresh_token;
		TwitchConfig.expiresAt = expires_at.toString();
	}

	// Credentials go in the form body: in the query string they ended up in error messages and logs
	async requestToken(params) {
		try {
			return await got.post('https://id.twitch.tv/oauth2/token', {
				form: {
					client_id: TwitchConfig.clientID,
					client_secret: TwitchConfig.clientSecret,
					...params,
				},
				timeout: TIMEOUT,
			}).json();
		} catch (error) {
			// No `cause`: got's error keeps the request options, client_secret included, and the logger would print them
			// eslint-disable-next-line preserve-caught-error
			throw new Error(`Twitch rejected the token request (${error.response?.statusCode ?? error.code}): ${error.response?.body || error.message}`);
		}
	}

	async connectWithCode(code, redirect_uri) {
		const { access_token, refresh_token, expires_in } = await this.requestToken({
			grant_type: 'authorization_code',
			code,
			redirect_uri,
		});

		this.updateTokens(access_token, refresh_token, expires_in);
		TwitchConfig.data = await this.getTwitchInfo(access_token);
	}

	async getAccessToken(force_renew = false) {
		if (
			!TwitchConfig.refreshToken ||
			!TwitchConfig.clientID ||
			!TwitchConfig.clientSecret
		) {return null;}

		if (
			isStillValid(TwitchConfig.expiresAt) &&
			TwitchConfig.accessToken &&
			!force_renew
		) {return TwitchConfig.accessToken;}

		this.renewingAccessToken ??= this.renewAccessToken().finally(() => { this.renewingAccessToken = null; });

		return this.renewingAccessToken;
	}

	async renewAccessToken() {
		pino.info('Renewing access token because it expired...');

		try {
			const json = await this.requestToken({
				grant_type: 'refresh_token',
				refresh_token: TwitchConfig.refreshToken,
			});

			const {
				access_token,
				refresh_token,
				expires_in,
			} = json;

			if (!access_token || !refresh_token || !expires_in) return;

			this.updateTokens(access_token, refresh_token, expires_in);

			// getTwitchInfo logs its errors; the data from the last time stays valid
			TwitchConfig.data = await this.getTwitchInfo(access_token).catch(() => undefined);

			return access_token;
		} catch (error) {
			pino.error('Error in Twitch.getAccessToken');
			pino.error(error);
			throw error;
		}
	}

	async getAppAccessToken(force_renew = false) {
		if (
			isStillValid(TwitchConfig.appExpiresAt) &&
			TwitchConfig.appAccessToken &&
			!force_renew
		) {return TwitchConfig.appAccessToken;}

		if (!this.hasAppCredentials()) {throw new Error(TWITCH_CREDENTIALS_MISSING);}

		this.renewingAppAccessToken ??= this.renewAppAccessToken().finally(() => { this.renewingAppAccessToken = null; });

		return this.renewingAppAccessToken;
	}

	async renewAppAccessToken() {
		pino.info('Renewing app access token because it expired...');

		try {
			const json = await this.requestToken({ grant_type: 'client_credentials' });

			const {
				access_token,
				expires_in,
			} = json;

			if (!access_token || !expires_in) return;

			const expires_at = Temporal.Now.instant().add({ seconds: expires_in });

			TwitchConfig.appAccessToken = access_token;
			TwitchConfig.appExpiresAt = expires_at.toString();

			return access_token;
		} catch (error) {
			pino.error('Error in Twitch.getAppAccessToken');
			pino.error(error);
			throw error;
		}
	}

	// Covers every Twitch category, including ones that are no game (Just Chatting, Music)
	async searchCategories(query) {
		try {
			const client_id = this.getClientID();

			const queryString = new URLSearchParams({ query, first: 100 });

			const json = await this.withToken(force => this.getAppAccessToken(force), access_token => Utils.getAsJSON(`https://api.twitch.tv/helix/search/categories?${queryString}`, {
				headers: {
					'Authorization': `Bearer ${access_token}`,
					'Client-ID': client_id,
				},
				timeout: TIMEOUT,
			}));

			return json.data || [];
		} catch (error) {
			pino.error('Error in Twitch.searchCategories');
			pino.error(error);
			throw error;
		}
	}

	async getGamesByTwitchID(twitch_id) {
		try {
			const client_id = this.getClientID();

			const idParams = Array.isArray(twitch_id) ? twitch_id : [twitch_id];

			const queryString = new URLSearchParams();
			idParams.forEach(id => queryString.append('id', id));

			const json = await this.withToken(force => this.getAppAccessToken(force), access_token => Utils.getAsJSON(`https://api.twitch.tv/helix/games?${queryString}`, {
				headers: {
					'Authorization': `Bearer ${access_token}`,
					'Client-ID': client_id,
				},
				timeout: TIMEOUT,
			}));

			return json.data || [];
		} catch (error) {
			pino.error('Error in Twitch.getGamesByTwitchID');
			pino.error(error);
			throw error;
		}
	}

	async updateChannelInformation({ title, game_id }) {
		if (!TwitchConfig.isEnabled) return true;

		try {
			const client_id = this.getClientID();
			const access_token = await this.getAccessToken();
			const broadcaster_id = this.getBroadcasterID();

			if (!client_id || !access_token || !broadcaster_id) {
				const error = new Error('No valid client_id, access token or broadcaster ID found.');

				pino.error('Error in Twitch.updateChannelInformation');
				pino.error(error);
				throw error;
			}

			const json = await this.withToken(force => this.getAccessToken(force), token => Utils.patchAsJSON(`https://api.twitch.tv/helix/channels?broadcaster_id=${broadcaster_id}`, {
				headers: {
					'Authorization': `Bearer ${token}`,
					'Client-ID': client_id,
				},
				timeout: TIMEOUT,
				body: JSON.stringify({
					title: TwitchConfig.titleReplacement.replace('{{videoTitle}}', () => title),
					game_id,
				}),
			}));

			return json;
		} catch (error) {
			pino.error('Error in Twitch.updateChannelInformation');
			pino.error(error);
			throw error;
		}
	}
}

export default new Twitch();
