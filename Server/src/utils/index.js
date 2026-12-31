import { setTimeout } from 'node:timers';
import { URL } from 'node:url';

import got from 'got';

import pino from '#utils/Pino.js';

export default class Utils {
	static async sleep(ms) {
		return new Promise(r => {
			setTimeout(r, ms);
		});
	}

	static async request(_url, options = {}) {
		const url = new URL(_url);

		try {
			return await got(url, options).json();
		} catch (error) {
			const status = error.response?.statusCode;
			const message = url.search ? error.message.replaceAll(url.search, '') : error.message;
			pino.error(`Error in Utils.request: ${options.method ?? 'GET'} ${url.host} (${status ?? error.code}): ${message}`);

			// No `cause`: got's error keeps the request options, access token included
			throw Object.assign(new Error(message), {
				code: error.code,
				response: error.response && { statusCode: status, body: error.response.body },
			});
		}
	}

	static async requestJSON(_url, options = {}) {
		try {
			options.headers = options.headers || {};
			options.headers['content-type'] = 'application/json';

			return this.request(_url, options);
		} catch (error) {
			pino.error('Error in Utils.requestJSON');
			pino.error(error);
			throw error;
		}
	}

	static async getAsJSON(url, options = {}) {
		return this.requestJSON(url, {
			...options,
			method: 'GET',
		});
	}

	static async postAsJSON(url, options = {}) {
		return this.requestJSON(url, {
			...options,
			method: 'POST',
		});
	}

	static async patchAsJSON(url, options = {}) {
		return this.requestJSON(url, {
			...options,
			method: 'PATCH',
		});
	}
}
