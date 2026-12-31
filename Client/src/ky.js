import ky from 'ky';
import { ref } from 'vue';

import { getPassword } from '@/password';

export const isLoading = ref(false);

export const API_URL = '/';

export async function getErrorMessage(error) {
	if (error?.response) {
		try {
			const text = await error.response.text();
			if (text) return text;
		} catch {
			// Fall back to error.message
		}
	}

	return error?.message || 'An unexpected error occurred';
}

function addAuthorization({ request }) {
	const password = getPassword();
	// Headers cannot carry characters above U+00FF and lose spaces at the ends
	if (password) request.headers.set('Authorization', encodeURIComponent(password));
}

export function getMPDForVideo(video) {
	return `${API_URL}api/youtube/get-mpd?videoId=${video.id}&videoQuality=${video.video_quality}`;
}

const api = ky.create({
	prefix: `${API_URL}api`,
	hooks: {
		beforeRequest: [
			() => isLoading.value = false,
			addAuthorization,
		],
		afterResponse: [
			async ({ response }) => {
				const contentType = response.headers.get('content-type');
				if (!contentType || !contentType.includes('application/json')) {
					return response;
				}

				const resClone = response.clone();
				const { data, message } = await resClone.json();

				if (!response.ok) {
					throw new Error(message || `HTTP Error ${response.status}`);
				}

				const body = typeof data === 'object' ? JSON.stringify(data) : (message || '');

				return new Response(body, {
					status: response.status,
					headers: response.headers,
				});
			},
		],
	},
});

export const auth = ky.create({
	prefix: `${API_URL}auth`,
	hooks: {
		beforeRequest: [
			addAuthorization,
		],
		afterResponse: [
			async ({ response }) => {
				const contentType = response.headers.get('content-type');
				if (!contentType || !contentType.includes('application/json')) {
					return response;
				}

				const resClone = response.clone();
				const { data, message } = await resClone.json();

				if (!response.ok) {
					throw new Error(message || `HTTP Error ${response.status}`);
				}

				const body = typeof data === 'object' ? JSON.stringify(data) : (message || '');

				return new Response(body, {
					status: response.status,
					headers: response.headers,
				});
			},
		],
	},
});

export const queue = ky.create({
	prefix: `${API_URL}api/queue`,
	hooks: {
		beforeRequest: [
			addAuthorization,
		],
		afterResponse: [
			async ({ response }) => {
				const contentType = response.headers.get('content-type');
				if (!contentType || !contentType.includes('application/json')) {
					return response;
				}

				const resClone = response.clone();
				const { data, message } = await resClone.json();

				if (!response.ok) {
					throw new Error(message || `HTTP Error ${response.status}`);
				}

				const body = typeof data === 'object' ? JSON.stringify(data) : (message || '');

				return new Response(body, {
					status: response.status,
					headers: response.headers,
				});
			},
		],
	},
});

export default api;
