import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';

const mocks = vi.hoisted(() => {
	const cookieStore = new Map();
	const socketListeners = new Map();
	const emitterListeners = new Map();

	const makeKyPromise = (fn, args) => {
		const promise = Promise.resolve().then(() => fn(...args));
		promise.json = () => promise;
		promise.text = () => promise;
		return promise;
	};

	const kyGet = vi.fn();
	const kyPost = vi.fn();
	const kyPut = vi.fn();
	const kyDelete = vi.fn();
	const authPost = vi.fn();
	const getErrorMessage = vi.fn(async error => error?.message || 'An unexpected error occurred');
	const ensureSocketConnected = vi.fn();
	const asyncEmit = vi.fn();
	const socketEmit = vi.fn();

	const socket = {
		emit: socketEmit,
		on: vi.fn((event, handler) => {
			if (!socketListeners.has(event)) socketListeners.set(event, new Set());
			socketListeners.get(event).add(handler);
		}),
		off: vi.fn((event, handler) => {
			const handlers = socketListeners.get(event);
			if (!handlers) return;
			if (handler) handlers.delete(handler);
			else socketListeners.delete(event);
		}),
	};

	const triggerSocketEvent = (event, payload) => {
		for (const handler of socketListeners.get(event) ?? []) {
			handler(payload);
		}
	};

	const emitter = {
		$on: vi.fn((event, handler) => {
			if (!emitterListeners.has(event)) emitterListeners.set(event, new Set());
			emitterListeners.get(event).add(handler);
		}),
		$once: vi.fn(),
		$off: vi.fn((event, handler) => {
			const handlers = emitterListeners.get(event);
			if (!handlers) return;
			if (handler) handlers.delete(handler);
			else emitterListeners.delete(event);
		}),
		$emit: vi.fn((event, ...args) => {
			for (const handler of emitterListeners.get(event) ?? []) {
				handler(...args);
			}
		}),
	};

	const cookies = {
		isKey: vi.fn(key => cookieStore.has(key)),
		get: vi.fn(key => cookieStore.get(key) ?? null),
		set: vi.fn((key, value) => cookieStore.set(key, value)),
		remove: vi.fn(key => cookieStore.delete(key)),
	};

	return {
		cookieStore,
		socketListeners,
		emitterListeners,
		makeKyPromise,
		kyGet,
		kyPost,
		kyPut,
		kyDelete,
		authPost,
		getErrorMessage,
		ensureSocketConnected,
		asyncEmit,
		socketEmit,
		socket,
		triggerSocketEvent,
		emitter,
		cookies,
	};
});

vi.mock('vue3-cookies', () => ({
	useCookies: () => ({ cookies: mocks.cookies }),
}));

vi.mock('@/ky', () => ({
	default: {
		get: (...args) => mocks.makeKyPromise(mocks.kyGet, args),
		post: (...args) => mocks.makeKyPromise(mocks.kyPost, args),
		put: (...args) => mocks.makeKyPromise(mocks.kyPut, args),
		delete: (...args) => mocks.makeKyPromise(mocks.kyDelete, args),
	},
	auth: {
		post: (...args) => mocks.makeKyPromise(mocks.authPost, args),
	},
	isLoading: ref(false),
	getErrorMessage: mocks.getErrorMessage,
}));

vi.mock('@/socket', () => ({
	state: reactive({
		connected: false,
		currentTime: 0,
		videoLength: 0,
	}),
	socket: mocks.socket,
	ensureSocketConnected: mocks.ensureSocketConnected,
	asyncEmit: mocks.asyncEmit,
}));

vi.mock('@/event-bus', () => ({
	default: mocks.emitter,
}));

import Authorization from '@/components/Authorization.vue';
import PlaybackHealthBanner from '@/components/PlaybackHealthBanner.vue';
import UpdateBanner from '@/components/UpdateBanner.vue';
import { useReleaseUpdate } from '@/releaseUpdate';
import { useSelfUpdate } from '@/selfUpdate';
import Dashboard from '@/views/Dashboard.vue';

const mountedWrappers = [];

const createTestRouter = () => createRouter({
	history: createMemoryHistory(),
	routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
});

const mountWithVuetify = async (component, options = {}) => {
	const vuetify = createVuetify({ components, directives });
	const router = createTestRouter();
	await router.push('/');
	await router.isReady();

	const wrapper = mount(component, {
		...options,
		global: {
			...options.global,
			plugins: [vuetify, router, ...(options.global?.plugins ?? [])],
		},
	});
	mountedWrappers.push(wrapper);
	return wrapper;
};

const findBtnByText = (wrapper, text) => wrapper
	.findAllComponents(components.VBtn)
	.find(btn => btn.text().trim() === text);

const findBtnByIcon = (wrapper, iconOrIcons) => {
	const icons = Array.isArray(iconOrIcons) ? iconOrIcons : [iconOrIcons];
	return wrapper
		.findAllComponents(components.VBtn)
		.find(btn => icons.includes(btn.props('icon')));
};

beforeEach(() => {
	mocks.cookieStore.clear();
	mocks.socketListeners.clear();
	mocks.emitterListeners.clear();

	mocks.kyGet.mockReset();
	mocks.kyPost.mockReset();
	mocks.kyPut.mockReset();
	mocks.kyDelete.mockReset();
	mocks.authPost.mockReset();
	mocks.getErrorMessage.mockClear();
	mocks.ensureSocketConnected.mockReset();
	mocks.asyncEmit.mockReset();
	mocks.socketEmit.mockReset();
	mocks.socket.on.mockClear();
	mocks.socket.off.mockClear();
	mocks.emitter.$on.mockClear();
	mocks.emitter.$once.mockClear();
	mocks.emitter.$off.mockClear();
	mocks.emitter.$emit.mockClear();
	mocks.cookies.isKey.mockClear();
	mocks.cookies.get.mockClear();
	mocks.cookies.set.mockClear();
	mocks.cookies.remove.mockClear();

	const release = useReleaseUpdate();
	release.status.value = null;
	release.isUpdating.value = false;
	release.error.value = '';

	const self = useSelfUpdate();
	self.status.value = null;
	self.isUpdating.value = false;
	self.error.value = '';
});

afterEach(() => {
	while (mountedWrappers.length > 0) {
		mountedWrappers.pop().unmount();
	}
	vi.useRealTimers();
});

describe('Authorization.vue', () => {
	it('auto-authenticates on mount when initial auth succeeds', async () => {
		mocks.authPost.mockResolvedValueOnce({ authenticated: true });

		const wrapper = await mountWithVuetify(Authorization);
		await flushPromises();

		expect(mocks.authPost).toHaveBeenCalledWith('');
		expect(mocks.ensureSocketConnected).toHaveBeenCalledTimes(1);
		expect(wrapper.emitted('authenticate')).toHaveLength(1);
		expect(wrapper.find('input').exists()).toBe(false);
	});

	it('shows login form when initial auth fails and authenticates on submit', async () => {
		mocks.authPost
			.mockRejectedValueOnce(new Error('Unauthorized'))
			.mockResolvedValueOnce({ authenticated: true });

		const wrapper = await mountWithVuetify(Authorization);
		await flushPromises();

		const authorizeBtn = findBtnByText(wrapper, 'Authorize');
		expect(authorizeBtn).toBeDefined();
		expect(authorizeBtn.props('disabled')).toBe(true);

		const input = wrapper.find('input');
		await input.setValue('my-secret');
		expect(authorizeBtn.props('disabled')).toBe(false);

		await authorizeBtn.trigger('click');
		await flushPromises();

		expect(mocks.cookies.set).toHaveBeenCalledWith('password', 'my-secret', '1y');
		expect(mocks.authPost).toHaveBeenCalledTimes(2);
		expect(mocks.ensureSocketConnected).toHaveBeenCalledTimes(1);
		expect(wrapper.emitted('authenticate')).toHaveLength(1);
	});

	it('shows validation error feedback when login fails with an error response', async () => {
		mocks.authPost
			.mockRejectedValueOnce(new Error('Unauthorized'))
			.mockRejectedValueOnce({
				response: new Response('Invalid password', { status: 401 }),
			});

		const wrapper = await mountWithVuetify(Authorization);
		await flushPromises();

		await wrapper.find('input').setValue('wrong-pass');
		await findBtnByText(wrapper, 'Authorize').trigger('click');
		await flushPromises();

		expect(wrapper.text()).toContain('Invalid password');
		expect(mocks.ensureSocketConnected).not.toHaveBeenCalled();
		expect(wrapper.emitted('authenticate')).toBeUndefined();
	});
});

describe('UpdateBanner.vue', () => {
	it('shows rollback warning alert when last_rollback is present', async () => {
		mocks.kyGet.mockImplementation(url => {
			if (url === 'update/release') {
				return {
					running: false,
					restarting: false,
					last_rollback: { from_version: '2.3.0', to_version: 'v2.3.1' },
				};
			}
			return { update_available: false };
		});

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();

		expect(wrapper.text()).toContain('Auto-update to v2.3.1 failed');
		expect(wrapper.text()).toContain('rolled back to v2.3.0');
	});

	it('shows update alert and disables Auto Update when can_auto_update is false', async () => {
		mocks.kyGet.mockImplementation(url => {
			if (url === 'update') {
				return {
					update_available: true,
					latest_version: 'v2.4.0',
					current_version: '2.3.1',
					can_auto_update: false,
					auto_update_blocked_reason: 'Source install',
				};
			}
			return { running: false, restarting: false, last_rollback: null };
		});

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();

		expect(wrapper.text()).toContain('v2.4.0');
		expect(wrapper.text()).toContain('installed: v2.3.1');
		expect(findBtnByText(wrapper, 'Auto Update').props('disabled')).toBe(true);
	});

	it('enables Auto Update when can_auto_update is true', async () => {
		mocks.kyGet.mockImplementation(url => {
			if (url === 'update') {
				return {
					update_available: true,
					latest_version: 'v2.4.0',
					current_version: '2.3.1',
					can_auto_update: true,
				};
			}
			return { running: false, restarting: false, last_rollback: null };
		});

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();

		expect(findBtnByText(wrapper, 'Auto Update').props('disabled')).toBe(false);
	});

	it('dismisses the update banner and posts to update/dismiss', async () => {
		mocks.kyGet.mockImplementation(url => {
			if (url === 'update') {
				return {
					update_available: true,
					latest_version: 'v2.4.0',
					current_version: '2.3.1',
					can_auto_update: true,
				};
			}
			return { running: false, restarting: false, last_rollback: null };
		});
		mocks.kyPost.mockResolvedValueOnce(undefined);

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();

		await findBtnByText(wrapper, "Don't remind me of this update").trigger('click');
		await flushPromises();

		expect(mocks.kyPost).toHaveBeenCalledWith('update/dismiss', { json: { version: 'v2.4.0' } });
		expect(wrapper.findComponent(components.VAlert).exists()).toBe(false);
	});
});

describe('PlaybackHealthBanner.vue', () => {
	it('is hidden when playback is ok and cookies are valid', async () => {
		mocks.kyGet.mockResolvedValueOnce({
			playback: { state: 'ok', failures: 0 },
			cookies: 'valid',
		});

		const wrapper = await mountWithVuetify(PlaybackHealthBanner);
		await flushPromises();

		expect(wrapper.findComponent(components.VAlert).exists()).toBe(false);
	});

	it('renders bot-check alert without cookies', async () => {
		mocks.kyGet.mockResolvedValueOnce({
			playback: { state: 'bot_check', bot_check_with_cookies: false },
			cookies: 'missing',
		});

		const wrapper = await mountWithVuetify(PlaybackHealthBanner);
		await flushPromises();

		expect(wrapper.findComponent(components.VAlert).exists()).toBe(true);
		expect(findBtnByText(wrapper, 'Add cookies')).toBeDefined();
		expect(findBtnByText(wrapper, 'Update AlwaysOnTV')).toBeUndefined();
	});

	it('renders bot-check alert with cookies', async () => {
		mocks.kyGet.mockResolvedValueOnce({
			playback: { state: 'bot_check', bot_check_with_cookies: true },
			cookies: 'valid',
		});

		const wrapper = await mountWithVuetify(PlaybackHealthBanner);
		await flushPromises();

		expect(findBtnByText(wrapper, 'Update cookies')).toBeDefined();
		expect(findBtnByText(wrapper, 'Update AlwaysOnTV')).toBeDefined();
	});

	it('renders failing alert with failure count and Update AlwaysOnTV button', async () => {
		mocks.kyGet.mockResolvedValueOnce({
			playback: { state: 'failing', failures: 4 },
			cookies: 'valid',
		});

		const wrapper = await mountWithVuetify(PlaybackHealthBanner);
		await flushPromises();

		expect(wrapper.text()).toContain('4 times in a row');
		expect(findBtnByText(wrapper, 'Update AlwaysOnTV')).toBeDefined();
		expect(findBtnByText(wrapper, 'Add cookies')).toBeUndefined();
		expect(findBtnByText(wrapper, 'Update cookies')).toBeUndefined();
	});

	it('renders expired cookies alert when playback is ok', async () => {
		mocks.kyGet.mockResolvedValueOnce({
			playback: { state: 'ok', failures: 0 },
			cookies: 'expired',
		});

		const wrapper = await mountWithVuetify(PlaybackHealthBanner);
		await flushPromises();

		expect(wrapper.text()).toContain('expired');
		expect(findBtnByText(wrapper, 'Update cookies')).toBeDefined();
		expect(findBtnByText(wrapper, 'Update AlwaysOnTV')).toBeUndefined();
	});
});

describe('Dashboard.vue playback controls regression', () => {
	const activeVideo = {
		id: 'vid-1',
		title: 'Sample Video',
		length: 120,
		thumbnail_url: 'https://example.com/thumb.jpg',
	};

	const mockDashboardInit = ({ currentVideo = activeVideo, playerActive = false } = {}) => {
		mocks.kyGet.mockImplementation(url => {
			if (url === 'queue') {
				return { current_video: currentVideo, items: [] };
			}
			if (url === 'history') {
				return { items: [] };
			}
			return {};
		});
		mocks.asyncEmit.mockResolvedValue({
			progress: 10,
			length: currentVideo?.length || 0,
			playerActive,
		});
	};

	const getControls = wrapper => ({
		playBtn: findBtnByIcon(wrapper, ['mdi-play', 'mdi-pause']),
		skipBtn: findBtnByIcon(wrapper, 'mdi-skip-next'),
		refreshBtn: findBtnByIcon(wrapper, 'mdi-refresh'),
		slider: wrapper.findComponent(components.VSlider),
	});

	it('disables and stops loading on all controls when playerActive is false', async () => {
		mockDashboardInit({ currentVideo: activeVideo, playerActive: false });

		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		const { playBtn, skipBtn, refreshBtn, slider } = getControls(wrapper);
		expect(playBtn.props('disabled')).toBe(true);
		expect(playBtn.props('loading')).toBe(false);
		expect(skipBtn.props('disabled')).toBe(true);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('disabled')).toBe(true);
		expect(refreshBtn.props('loading')).toBe(false);
		expect(slider.props('disabled')).toBe(true);

		await playBtn.trigger('click');
		await skipBtn.trigger('click');
		await refreshBtn.trigger('click');
		slider.vm.$emit('end', 30);
		await flushPromises();

		expect(mocks.socketEmit).not.toHaveBeenCalled();
		expect(playBtn.props('loading')).toBe(false);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);

		mocks.triggerSocketEvent('next_video');
		await flushPromises();

		expect(playBtn.props('loading')).toBe(false);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);
	});

	it('disables controls and clears loading when there is no active video', async () => {
		mockDashboardInit({ currentVideo: {}, playerActive: true });

		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		const { playBtn, skipBtn, refreshBtn, slider } = getControls(wrapper);
		expect(playBtn.props('disabled')).toBe(true);
		expect(playBtn.props('loading')).toBe(false);
		expect(skipBtn.props('disabled')).toBe(true);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('disabled')).toBe(true);
		expect(refreshBtn.props('loading')).toBe(false);
		expect(slider.props('disabled')).toBe(true);

		slider.vm.$emit('end', 30);
		await flushPromises();
		expect(mocks.socketEmit).not.toHaveBeenCalledWith('set_video_time', 30);
		expect(playBtn.props('loading')).toBe(false);

		mocks.triggerSocketEvent('next_video');
		await flushPromises();

		expect(playBtn.props('loading')).toBe(false);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);
	});

	it('clears loading immediately on player_status inactive or empty queue_history_update', async () => {
		mockDashboardInit({ currentVideo: activeVideo, playerActive: true });

		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		const { playBtn, skipBtn, refreshBtn, slider } = getControls(wrapper);
		expect(skipBtn.props('disabled')).toBe(false);

		await skipBtn.trigger('click');
		await flushPromises();
		expect(mocks.socketEmit).toHaveBeenCalledWith('skip_video');
		expect(skipBtn.props('loading')).toBe(true);
		expect(slider.props('disabled')).toBe(true);

		mocks.triggerSocketEvent('player_status', { active: false });
		await flushPromises();

		expect(playBtn.props('disabled')).toBe(true);
		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);

		mocks.triggerSocketEvent('player_status', { active: true });
		await flushPromises();
		await refreshBtn.trigger('click');
		await flushPromises();
		expect(mocks.socketEmit).toHaveBeenCalledWith('refresh_video');
		expect(refreshBtn.props('loading')).toBe(true);

		mocks.triggerSocketEvent('queue_history_update', {
			queue: { current_video: {}, items: [] },
			history: { items: [] },
		});
		await flushPromises();

		expect(refreshBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('disabled')).toBe(true);
	});

	it('clears loading via the 5s safety timeout if no player update arrives', async () => {
		vi.useFakeTimers();
		mockDashboardInit({ currentVideo: activeVideo, playerActive: true });

		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		const { skipBtn, refreshBtn, slider } = getControls(wrapper);
		await skipBtn.trigger('click');
		await flushPromises();
		expect(skipBtn.props('loading')).toBe(true);
		expect(refreshBtn.props('loading')).toBe(true);
		expect(slider.props('disabled')).toBe(true);

		await vi.advanceTimersByTimeAsync(5000);
		await flushPromises();

		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);
		expect(slider.props('disabled')).toBe(false);
	});
});
