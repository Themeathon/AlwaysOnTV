import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGet = vi.hoisted(() => vi.fn());
const mockPost = vi.hoisted(() => vi.fn());

vi.mock('@/ky', () => ({
	default: {
		get: (...args) => ({ json: () => mockGet(...args) }),
		post: (...args) => ({ json: () => mockPost(...args) }),
	},
}));

import { useReleaseUpdate } from '@/releaseUpdate';
import { useSelfUpdate } from '@/selfUpdate';

describe('update composables', () => {
	let originalLocation;
	let reloadMock;

	const resetStates = () => {
		const release = useReleaseUpdate();
		release.status.value = null;
		release.isUpdating.value = false;
		release.error.value = '';

		const self = useSelfUpdate();
		self.status.value = null;
		self.isUpdating.value = false;
		self.error.value = '';
	};

	beforeEach(() => {
		vi.useFakeTimers();
		mockGet.mockReset();
		mockPost.mockReset();
		resetStates();

		reloadMock = vi.fn();
		originalLocation = window.location;
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: {
				...originalLocation,
				reload: reloadMock,
			},
		});
	});

	afterEach(() => {
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: originalLocation,
		});
		vi.useRealTimers();
	});

	describe('fetchReleaseUpdateStatus', () => {
		it('stores status returned by update/release', async () => {
			const payload = { running: false, restarting: false, last_rollback: null };
			mockGet.mockResolvedValueOnce(payload);

			const { status, fetchReleaseUpdateStatus } = useReleaseUpdate();
			await fetchReleaseUpdateStatus();

			expect(mockGet).toHaveBeenCalledWith('update/release');
			expect(status.value).toEqual(payload);
		});

		it('resets status to null when fetching fails', async () => {
			const { status, fetchReleaseUpdateStatus } = useReleaseUpdate();
			status.value = { running: false, restarting: false };
			mockGet.mockRejectedValueOnce(new Error('offline'));

			await fetchReleaseUpdateStatus();

			expect(status.value).toBeNull();
		});
	});

	describe.each([
		{
			name: 'useReleaseUpdate',
			endpoint: 'update/release',
			useComposable: useReleaseUpdate,
			start: composable => composable.startReleaseUpdate(),
		},
		{
			name: 'useSelfUpdate',
			endpoint: 'update/self',
			useComposable: useSelfUpdate,
			start: composable => composable.startSelfUpdate(),
		},
	])('$name', ({ endpoint, useComposable, start }) => {
		it('polls through restart and network error, then reloads when server is back', async () => {
			mockPost.mockResolvedValueOnce({ running: true, restarting: false, step: 'downloading' });
			mockGet
				.mockResolvedValueOnce({ running: true, restarting: true, step: 'restarting' })
				.mockRejectedValueOnce(new Error('Network error'))
				.mockResolvedValueOnce({ running: false, restarting: false });

			const composable = useComposable();
			const promise = start(composable);

			await vi.advanceTimersByTimeAsync(0);
			expect(mockPost).toHaveBeenCalledWith(endpoint);
			expect(composable.isUpdating.value).toBe(true);
			expect(composable.status.value).toEqual({ running: true, restarting: false, step: 'downloading' });

			await vi.advanceTimersByTimeAsync(2000);
			expect(composable.status.value).toEqual({ running: true, restarting: true, step: 'restarting' });
			expect(reloadMock).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(2000);
			expect(composable.error.value).toBe('');
			expect(reloadMock).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(2000);
			await promise;

			expect(mockGet).toHaveBeenCalledTimes(3);
			expect(mockGet).toHaveBeenNthCalledWith(1, endpoint);
			expect(mockGet).toHaveBeenNthCalledWith(2, endpoint);
			expect(mockGet).toHaveBeenNthCalledWith(3, endpoint);
			expect(reloadMock).toHaveBeenCalledTimes(1);
			expect(composable.isUpdating.value).toBe(false);
			expect(composable.error.value).toBe('');
		});

		it('surfaces server error and stops updating without reloading', async () => {
			mockPost.mockResolvedValueOnce({ running: true, restarting: false });
			mockGet.mockResolvedValueOnce({ running: false, restarting: false, error: 'Verification failed' });

			const composable = useComposable();
			const promise = start(composable);

			await vi.advanceTimersByTimeAsync(2000);
			await promise;

			expect(composable.error.value).toBe('Verification failed');
			expect(composable.isUpdating.value).toBe(false);
			expect(reloadMock).not.toHaveBeenCalled();
		});

		it('surfaces POST rejection error and resets isUpdating', async () => {
			mockPost.mockRejectedValueOnce(new Error('Already running'));

			const composable = useComposable();
			await start(composable);

			expect(composable.error.value).toBe('Already running');
			expect(composable.isUpdating.value).toBe(false);
			expect(reloadMock).not.toHaveBeenCalled();
		});

		it('ignores duplicate start calls while an update is already running', async () => {
			mockPost.mockResolvedValueOnce({ running: true, restarting: false });
			mockGet.mockResolvedValueOnce({ running: false, restarting: false });

			const composable = useComposable();
			const first = start(composable);
			await Promise.resolve();

			expect(composable.isUpdating.value).toBe(true);
			await start(composable);

			expect(mockPost).toHaveBeenCalledTimes(1);

			await vi.advanceTimersByTimeAsync(2000);
			await first;

			expect(composable.isUpdating.value).toBe(false);
		});
	});
});
