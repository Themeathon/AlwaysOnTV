import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ password: '' }));

vi.mock('@/password', () => ({ getPassword: () => mocks.password }));

import api, { API_URL, auth, getErrorMessage, getMPDForVideo, isLoading, queue } from '@/ky';

const clients = [
	{ name: 'api', client: api, path: 'videos', expectedPrefix: '/api/videos' },
	{ name: 'auth', client: auth, path: '', expectedPrefix: '/auth' },
	{ name: 'queue', client: queue, path: 'random', expectedPrefix: '/api/queue/random' },
];

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), {
	status,
	headers: { 'content-type': 'application/json' },
});

describe('getErrorMessage', () => {
	it('returns response text body when present', async () => {
		const error = {
			message: 'Fallback message',
			response: new Response('Detailed server error', { status: 400 }),
		};

		await expect(getErrorMessage(error)).resolves.toBe('Detailed server error');
	});

	it('falls back to error.message when response body is empty', async () => {
		const error = {
			message: 'Fallback message',
			response: new Response('', { status: 500 }),
		};

		await expect(getErrorMessage(error)).resolves.toBe('Fallback message');
	});

	it('falls back to error.message when response.text() throws', async () => {
		const error = {
			message: 'Stream error',
			response: {
				text: () => Promise.reject(new Error('read failed')),
			},
		};

		await expect(getErrorMessage(error)).resolves.toBe('Stream error');
	});

	it('returns plain Error message', async () => {
		await expect(getErrorMessage(new Error('Network offline'))).resolves.toBe('Network offline');
	});

	it('returns default fallback for null, undefined, empty object, or empty Error', async () => {
		await expect(getErrorMessage(null)).resolves.toBe('An unexpected error occurred');
		await expect(getErrorMessage(undefined)).resolves.toBe('An unexpected error occurred');
		await expect(getErrorMessage({})).resolves.toBe('An unexpected error occurred');
		await expect(getErrorMessage(new Error(''))).resolves.toBe('An unexpected error occurred');
	});
});

describe('getMPDForVideo', () => {
	it('constructs the MPD endpoint URL with video id and quality', () => {
		const url = getMPDForVideo({ id: 'abc123', video_quality: '1080p' });
		expect(url).toBe(`${API_URL}api/youtube/get-mpd?videoId=abc123&videoQuality=1080p`);
		expect(url).toBe('/api/youtube/get-mpd?videoId=abc123&videoQuality=1080p');
	});
});

describe('ky client hooks', () => {
	let fetchMock;

	beforeEach(() => {
		mocks.password = '';
		isLoading.value = false;
		fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('resets isLoading to false before an api request', async () => {
		isLoading.value = true;
		fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: { ok: true } }));

		await api.get('videos').json();

		expect(isLoading.value).toBe(false);
	});

	describe.each(clients)('$name client', ({ client, path, expectedPrefix }) => {
		it('injects Authorization header when password cookie exists', async () => {
			mocks.password = 'secret-pass';
			fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: { ok: true } }));

			await client.get(path).json();

			const [request] = fetchMock.mock.calls[0];
			expect(request.url).toContain(expectedPrefix);
			expect(request.headers.get('Authorization')).toBe('secret-pass');
		});

		it.each(['пароль 🔑', ' spaces ', '100%'])('encodes the password %j, which a header cannot carry as it is', async password => {
			mocks.password = password;
			fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: { ok: true } }));

			await client.get(path).json();

			const [request] = fetchMock.mock.calls[0];
			expect(request.headers.get('Authorization')).toBe(encodeURIComponent(password));
		});

		it('omits Authorization header when password cookie is absent', async () => {
			fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'success', data: { ok: true } }));

			await client.get(path).json();

			const [request] = fetchMock.mock.calls[0];
			expect(request.headers.get('Authorization')).toBeNull();
		});

		it('unwraps JSON envelope data objects', async () => {
			fetchMock.mockResolvedValueOnce(jsonResponse({
				status: 'success',
				data: { id: 7, title: 'Demo' },
			}));

			const result = await client.get(path).json();

			expect(result).toEqual({ id: 7, title: 'Demo' });
		});

		it('returns message string when data is not an object', async () => {
			fetchMock
				.mockResolvedValueOnce(jsonResponse({ status: 'success', message: 'Removed' }))
				.mockResolvedValueOnce(jsonResponse({ status: 'success', data: 123, message: 'Updated' }))
				.mockResolvedValueOnce(jsonResponse({ status: 'success' }));

			await expect(client.get(path).text()).resolves.toBe('Removed');
			await expect(client.get(path).text()).resolves.toBe('Updated');
			await expect(client.get(path).text()).resolves.toBe('');
		});

		it('throws Error(message) for non-OK JSON responses and falls back to HTTP status', async () => {
			fetchMock
				.mockResolvedValueOnce(jsonResponse({ status: 'error', message: 'Bad input' }, 400))
				.mockResolvedValueOnce(jsonResponse({ status: 'error' }, 404));

			await expect(client.get(path, { retry: 0 })).rejects.toThrow('Bad input');
			await expect(client.get(path, { retry: 0 })).rejects.toThrow('HTTP Error 404');
		});

		it('passes non-JSON responses through untouched', async () => {
			fetchMock
				.mockResolvedValueOnce(new Response('plain text body', {
					status: 200,
					headers: { 'content-type': 'text/plain' },
				}))
				.mockResolvedValueOnce(new Response('<MPD></MPD>', {
					status: 200,
					headers: { 'content-type': 'application/dash+xml' },
				}))
				.mockResolvedValueOnce(new Response('raw without header', {
					status: 200,
				}));

			await expect(client.get(path).text()).resolves.toBe('plain text body');
			await expect(client.get(path).text()).resolves.toBe('<MPD></MPD>');
			await expect(client.get(path).text()).resolves.toBe('raw without header');
		});
	});
});
