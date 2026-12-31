import { URLSearchParams } from 'node:url';

import got from 'got';

import { YouTubeConfig } from '#utils/Config.js';
import pino from '#utils/Pino.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API_URL = 'https://www.googleapis.com/youtube/v3';

export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube';

// A request that hangs must not hold up the title updates behind it
const TIMEOUT = { request: 15_000 };

// YouTube rejects longer titles and the characters < and >
const MAX_TITLE_LENGTH = 100;

class YouTube {
	// Last title sent, so an unchanged title costs no quota (about 52 units per change, 10,000 a day)
	lastTitle = null;
	lastError = null;
	renewingAccessToken = null;

	hasAppCredentials() {
		return Boolean(YouTubeConfig.clientID && YouTubeConfig.clientSecret);
	}

	// Credentials go in the form body, so they never show up in URLs, error messages or logs
	async requestToken(params) {
		try {
			return await got.post(TOKEN_URL, {
				form: {
					client_id: YouTubeConfig.clientID,
					client_secret: YouTubeConfig.clientSecret,
					...params,
				},
				timeout: TIMEOUT,
			}).json();
		} catch (error) {
			// No `cause`: got's error keeps the request options, client_secret included, and the logger would print them
			// eslint-disable-next-line preserve-caught-error
			throw new Error(`Google rejected the token request (${error.response?.statusCode ?? error.code}): ${error.response?.body || error.message}`);
		}
	}

	async connectWithCode(code, redirect_uri) {
		const { access_token, refresh_token, expires_in } = await this.requestToken({
			grant_type: 'authorization_code',
			code,
			redirect_uri,
		});

		YouTubeConfig.accessToken = access_token;
		YouTubeConfig.refreshToken = refresh_token;
		YouTubeConfig.expiresAt = Date.now() + expires_in * 1000;

		const { items } = await this.api('GET', 'channels', { part: 'snippet', mine: true });
		YouTubeConfig.channel = items?.[0] ? { id: items[0].id, title: items[0].snippet.title } : null;

		this.lastTitle = null;
		this.lastError = null;
	}

	async getAccessToken() {
		// A minute of margin, so a token does not expire mid-request
		if (YouTubeConfig.accessToken && YouTubeConfig.expiresAt > Date.now() + 60_000) {return YouTubeConfig.accessToken;}

		if (!YouTubeConfig.refreshToken) {throw new Error('YouTube is not connected. Click "Connect with YouTube" in Settings.');}

		this.renewingAccessToken ??= this.renewAccessToken().finally(() => { this.renewingAccessToken = null; });

		return this.renewingAccessToken;
	}

	async renewAccessToken() {
		pino.info('Renewing YouTube access token because it expired...');

		// Google keeps the refresh token valid and only returns a new access token
		const { access_token, expires_in } = await this.requestToken({
			grant_type: 'refresh_token',
			refresh_token: YouTubeConfig.refreshToken,
		});

		YouTubeConfig.accessToken = access_token;
		YouTubeConfig.expiresAt = Date.now() + expires_in * 1000;

		return access_token;
	}

	async api(method, resource, searchParams, json) {
		try {
			return await got(`${API_URL}/${resource}`, {
				method,
				searchParams: new URLSearchParams(searchParams),
				headers: { Authorization: `Bearer ${await this.getAccessToken()}` },
				json,
				timeout: TIMEOUT,
			}).json();
		} catch (error) {
			let reason;
			try { reason = JSON.parse(error.response?.body)?.error; } catch { /* not JSON */ }
			const message = reason?.errors?.[0]?.reason === 'quotaExceeded'
				? 'The daily YouTube API quota is used up. Title updates resume tomorrow.'
				: reason?.message || error.message;

			// eslint-disable-next-line preserve-caught-error
			throw new Error(`YouTube ${method} ${resource} failed: ${message}`);
		}
	}

	buildTitle(videoTitle) {
		return YouTubeConfig.titleReplacement
			.replace('{{videoTitle}}', () => videoTitle)
			.replace(/[<>]/g, '')
			.slice(0, MAX_TITLE_LENGTH)
			.trim();
	}

	async updateTitle(videoTitle) {
		if (!YouTubeConfig.isEnabled || !YouTubeConfig.refreshToken) return;

		const title = this.buildTitle(videoTitle);
		if (title === this.lastTitle) return;

		try {
			// broadcastStatus only lists the authenticated channel's broadcasts
			const { items: broadcasts } = await this.api('GET', 'liveBroadcasts', { part: 'id', broadcastStatus: 'active', broadcastType: 'all' });
			const broadcastId = broadcasts?.[0]?.id;

			if (!broadcastId) {
				pino.info('[YouTube] Not live, skipping title update');
				return;
			}

			const { items: videos } = await this.api('GET', 'videos', { part: 'snippet', id: broadcastId });
			const snippet = videos?.[0]?.snippet;
			if (!snippet) throw new Error(`YouTube returned no video for broadcast ${broadcastId}`);

			// videos.update replaces the whole snippet: fields left out (description, tags) would be deleted
			await this.api('PUT', 'videos', { part: 'snippet' }, {
				id: broadcastId,
				snippet: {
					title,
					description: snippet.description,
					tags: snippet.tags,
					categoryId: snippet.categoryId,
					defaultLanguage: snippet.defaultLanguage,
				},
			});

			pino.info(`[YouTube] Updated stream title to "${title}"`);
			this.lastTitle = title;
			this.lastError = null;
		} catch (error) {
			this.lastError = error.message;
			throw error;
		}
	}
}

export default new YouTube();
