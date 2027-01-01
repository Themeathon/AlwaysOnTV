import { readFileSync } from 'node:fs';
import path from 'node:path';

import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';

const mocks = vi.hoisted(() => {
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

	const password = {
		getPassword: vi.fn(() => ''),
		savePassword: vi.fn(),
		playerKey: '',
	};

	return {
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
		password,
	};
});

vi.mock('@/password', () => mocks.password);

vi.mock('@/ky', () => ({
	API_URL: '/',
	default: {
		get: (...args) => mocks.makeKyPromise(mocks.kyGet, args),
		post: (...args) => mocks.makeKyPromise(mocks.kyPost, args),
		put: (...args) => mocks.makeKyPromise(mocks.kyPut, args),
		delete: (...args) => mocks.makeKyPromise(mocks.kyDelete, args),
	},
	auth: {
		post: (...args) => mocks.makeKyPromise(mocks.authPost, args),
	},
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
import ObsIncidentBanner from '@/components/ObsIncidentBanner.vue';
import OriginalDate from '@/components/OriginalDate.vue';
import PlaybackHealthBanner from '@/components/PlaybackHealthBanner.vue';
import UpdateBanner from '@/components/UpdateBanner.vue';
import { formats } from '@/formats';
import { useReleaseUpdate } from '@/releaseUpdate';
import { useSelfUpdate } from '@/selfUpdate';
import { state } from '@/socket';
import Dashboard from '@/views/Dashboard.vue';
import Settings from '@/views/Settings.vue';
import Videos from '@/views/videos/Videos.vue';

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

beforeEach(() => {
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
	mocks.emitter.$off.mockClear();
	mocks.emitter.$emit.mockClear();
	mocks.password.savePassword.mockClear();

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
	// v-main only works inside v-app
	const mountLogin = async () => {
		const app = await mountWithVuetify(() => h(components.VApp, () => h(Authorization)));
		return app.findComponent(Authorization);
	};

	it('auto-authenticates on mount when initial auth succeeds', async () => {
		mocks.authPost.mockResolvedValueOnce({ authenticated: true });

		const wrapper = await mountLogin();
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

		const wrapper = await mountLogin();
		await flushPromises();

		const loginBtn = findBtnByText(wrapper, 'Log in');
		expect(loginBtn).toBeDefined();
		expect(loginBtn.props('disabled')).toBe(true);

		const input = wrapper.find('input');
		expect(input.attributes('type')).toBe('password');
		await input.setValue('my-secret');
		expect(loginBtn.props('disabled')).toBe(false);

		await wrapper.find('form').trigger('submit');
		await flushPromises();

		expect(mocks.password.savePassword).toHaveBeenCalledWith('my-secret');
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

		const wrapper = await mountLogin();
		await flushPromises();

		await wrapper.find('input').setValue('wrong-pass');
		await wrapper.find('form').trigger('submit');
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
					last_rollback: { from_version: '2.3.0', to_version: 'v2.3.1', reason: 'applying it failed: ENOSPC' },
				};
			}
			return { update_available: false };
		});

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();

		expect(wrapper.text().replace(/\s+/g, ' ')).toContain('Auto-update from v2.3.0 to v2.3.1 failed. Reason: applying it failed: ENOSPC');
		// The server cannot tell here whether everything was restored
		expect(wrapper.text()).not.toMatch(/safely|restored/);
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

	it('says before a beta and after an update where the data is saved', async () => {
		localStorage.removeItem('closed_backup_notice');
		const update = { update_available: true, latest_version: 'v3.1.0-beta.1', current_version: '3.0.0', can_auto_update: true };
		const last_backup = { path: '/aotv/backups/pre-v3.0.0-from-2.4.1-x', from_version: '2.4.1' };
		mocks.kyGet.mockImplementation(url => url === 'update' ? update : { last_backup });
		const text = wrapper => wrapper.text().replace(/\s+/g, ' ');

		const wrapper = await mountWithVuetify(UpdateBanner);
		await flushPromises();
		expect(text(wrapper)).toContain('folder backups, so you can go back to v3.0.0.');
		expect(text(wrapper)).toContain(`Your data from before (v2.4.1) is saved in ${last_backup.path}`);

		await wrapper.find('.v-alert__close button').trigger('click');
		expect(text(wrapper)).not.toContain(last_backup.path);

		update.latest_version = 'v3.1.0';
		const next = await mountWithVuetify(UpdateBanner);
		await flushPromises();
		expect(text(next)).toContain('v3.1.0');
		expect(text(next)).not.toMatch(/beta|backups/);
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

describe('ObsIncidentBanner.vue', () => {
	it('is only shown during an incident, and resolves it', async () => {
		state.obs = { incident: null, player: null };
		const wrapper = await mountWithVuetify(ObsIncidentBanner);
		expect(wrapper.find('button').exists()).toBe(false);

		state.obs = { incident: { scene: 'TV', since: 1 }, player: { level: 5, scenes: [] } };
		await flushPromises();
		expect(wrapper.text()).toContain('"TV"');
		expect(wrapper.text()).not.toContain('yourself');
		await wrapper.find('button').trigger('click');
		expect(mocks.socketEmit).toHaveBeenCalledWith('obs_resolve');

		state.obs = { ...state.obs, player: null };
		await flushPromises();
		expect(wrapper.text()).toContain('yourself');
		state.obs = null;
	});
});

describe('Settings.vue restart tips', () => {
	it('show the recommended times as soon as the restart is turned on', async () => {
		mocks.kyGet.mockResolvedValue({ twitch: {}, youtube: {}, local_media: {}, obs: { restart_enabled: false, restart_minutes: 720 } });
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const tips = () => wrapper.findAll('.brand-tip').map(tip => tip.text());
		expect(tips()).toEqual([]);

		wrapper.vm.$.setupState.obs.restart_enabled = true;
		await flushPromises();
		expect(tips()).toEqual([
			expect.stringContaining('Recommended for YouTube: 11 hours 55 minutes.'),
			expect.stringContaining('Recommended for Twitch: 47 hours 55 minutes.'),
		]);
	});
});

describe('Settings.vue guide link', () => {
	it('opens a page and heading that exist in the guide, for every tab', async () => {
		mocks.kyGet.mockResolvedValue({ twitch: {}, youtube: {}, local_media: {} });
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;

		for (const { value, title } of form.sections) {
			form.tab = value;
			await flushPromises();
			const { href } = wrapper.find(`[aria-label="Open guide: ${title}"]`).attributes();
			const [page, heading] = href.replace('https://themeathon.github.io/AlwaysOnTV/', '').split('#');
			const source = readFileSync(path.join(import.meta.dirname, '../../docs/src', page.replace('.html', '.md')), 'utf8');
			const headings = [...source.matchAll(/^#+ (.+)$/gm)].map(([, text]) => text.toLowerCase().replaceAll(' ', '-'));
			if (heading) expect(headings).toContain(heading);
		}
	});
});

describe('Settings.vue date and time', () => {
	it('shows and saves the chosen formats', async () => {
		const chosen = { date: 'D MMM YYYY', clock: '24h', week_start: 1 };
		mocks.kyGet.mockResolvedValue({ twitch: {}, youtube: {}, local_media: {}, password_enabled: true, formats: chosen });
		mocks.kyPost.mockResolvedValue({});
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		const tab = wrapper.find('[data-tab="formats"]');

		expect(tab.text()).toContain('14 Mar 2016');
		expect(form.changedSections.has('formats')).toBe(false);
		form.chosenFormats.date = 'DD.MM.YYYY';
		await flushPromises();
		expect(tab.text()).toContain('14.03.2016');
		expect(form.changedSections.has('formats')).toBe(true);
		await form.saveSettings();
		expect(mocks.kyPost).toHaveBeenLastCalledWith('settings', { json: expect.objectContaining({ formats: { ...chosen, date: 'DD.MM.YYYY' } }) });
	});
});

describe('OriginalDate.vue', () => {
	const standard = { ...formats };
	afterEach(() => Object.assign(formats, standard));

	const open = async modelValue => {
		const wrapper = await mountWithVuetify(OriginalDate, { props: { modelValue, 'onUpdate:modelValue': value => wrapper.setProps({ modelValue: value }) } });
		const input = wrapper.find('input');
		// As a browser does it, character by character
		const type = async text => {
			for (const data of text) {
				const { element } = input;
				const at = element.selectionStart;
				element.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data, bubbles: true, cancelable: true }));
				element.value = element.value.slice(0, at) + data + element.value.slice(element.selectionEnd);
				element.setSelectionRange(at + 1, at + 1);
				element.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data, bubbles: true }));
				await flushPromises();
			}
		};
		const leave = async () => { await input.trigger('blur'); await flushPromises(); };
		return { wrapper, input, type, leave, saved: () => wrapper.props('modelValue') };
	};

	it('shows and reads every format, and always saves the plain day', async () => {
		for (const [date, text] of [
			['D MMM YYYY', '14/03/2016'], ['MMM D, YYYY', '03/14/2016'], ['DD/MM/YYYY', '14/03/2016'],
			['MM/DD/YYYY', '03/14/2016'], ['DD.MM.YYYY', '14.03.2016'], ['YYYY-MM-DD', '2016-03-14'],
		]) {
			formats.date = date;
			expect((await open('2016-03-14')).input.element.value).toBe(text);
			const empty = await open(null);
			await empty.type(text.replace(/\D/g, ''));
			expect(empty.input.element.value).toBe(text);
			expect(empty.saved()).toBe('2016-03-14');
			await empty.leave();
			expect(empty.saved()).toBe('2016-03-14');
		}
	});

	it('spells the month out, since 03/04/2016 could be two days', async () => {
		expect((await open('2016-04-03')).wrapper.text()).toContain('3 Apr 2016. When this was recorded');
		formats.date = 'MM/DD/YYYY';
		expect((await open('2016-04-03')).wrapper.text()).not.toContain('Apr');
	});

	it('reads a pasted YYYY-MM-DD in every format', async () => {
		for (const date of ['D MMM YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']) {
			formats.date = date;
			const field = await open('2020-01-01');
			await field.input.trigger('paste', { clipboardData: { getData: () => ' 2016-03-14 ' } });
			await field.leave();
			expect(field.saved()).toBe('2016-03-14');
			expect(field.input.element.value).toBe({ 'D MMM YYYY': '14/03/2016', 'MM/DD/YYYY': '03/14/2016', 'YYYY-MM-DD': '2016-03-14' }[date]);
		}
	});

	it('goes back to the last date after a mistake, and can be emptied', async () => {
		const field = await open('2016-03-14');
		await field.input.setValue('');
		expect(field.saved()).toBe(null);
		for (const text of ['abc', '14/0', '14/03/0201']) {
			await field.type(text);
			expect(field.saved()).toBe(null);
			await field.leave();
			expect([field.saved(), field.input.element.value]).toEqual([null, '']);
		}
		// There is no 31 April
		await field.type('31042016');
		expect([field.saved(), field.input.element.value]).toEqual(['2016-04-30', '30/04/2016']);
	});

	it('saves the day that was picked', async () => {
		const field = await open('2016-03-14');
		for (const day of [new Date(2016, 2, 1), new Date(2016, 2, 31, 23, 59)]) {
			field.wrapper.findComponent(components.VDateInput).vm.$emit('update:modelValue', day);
			await flushPromises();
			expect(field.saved()).toBe(`2016-03-${String(day.getDate()).padStart(2, '0')}`);
		}
	});
});

describe('Settings.vue notifications', () => {
	it('needs a Discord webhook, tests it before saving, and never sends what belongs to the server', async () => {
		const obs = { restart_enabled: false, restart_minutes: 720, fallback_scene: '' };
		const notifications = { discord_enabled: false, discord_webhook_url: '', ping_enabled: false, ping_type: 'user', ping_id: '', fallback: false };
		mocks.kyGet.mockResolvedValue({
			twitch: {}, youtube: {}, local_media: {}, password_enabled: true,
			obs: { ...obs, incident: null }, notifications: { ...notifications, last_version: 'v1' },
		});
		mocks.kyPost.mockClear().mockResolvedValue({});
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;

		form.notifications.discord_enabled = true;
		form.notifications.discord_webhook_url = 'https://example.com/api/webhooks/1/a';
		expect(form.canSave).toBe(false);
		const url = 'https://discord.com/api/webhooks/1/a-B_c';
		form.notifications.discord_webhook_url = url;
		expect(form.canSave).toBe(true);

		await form.testWebhook();
		expect(mocks.kyPost).toHaveBeenCalledWith('settings/test-notification', { json: { discord_webhook_url: url } });

		form.notifications.ping_enabled = true;
		form.notifications.ping_id = '@justin';
		expect(form.canSave).toBe(false);
		const ping = { ping_enabled: true, ping_type: 'role', ping_id: '123456789012345678' };
		Object.assign(form.notifications, ping);
		expect(form.canSave).toBe(true);
		await form.testWebhook();
		expect(mocks.kyPost).toHaveBeenLastCalledWith('settings/test-notification', { json: { discord_webhook_url: url, ping: { type: 'role', id: ping.ping_id } } });

		form.obsRestartHours = null;
		form.obsRestartMinutes = 30;
		await form.saveSettings();
		expect(mocks.kyPost).toHaveBeenLastCalledWith('settings', { json: expect.objectContaining({
			obs: { ...obs, restart_minutes: 30 },
			notifications: { ...notifications, ...ping, discord_enabled: true, discord_webhook_url: url },
		}) });
	});
});

describe('Settings.vue stream info', () => {
	it('shows the address once it is saved, replaces it, and never sends the key', async () => {
		const streamInfo = { files_enabled: false, web_enabled: false, schedule_enabled: false, template: '{{title}}' };
		const settings = { twitch: {}, youtube: {}, local_media: {}, password_enabled: true, stream_info_folder: '/data/stream-info', schedule_path: '/data/stream-info/schedule.json', stream_info: { ...streamInfo, key: '' } };
		mocks.kyGet.mockResolvedValue(settings);
		mocks.kyPost.mockClear().mockResolvedValue({});
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		const tab = () => wrapper.find('[data-tab="stream-info"]');

		expect(form.changedSections.has('stream-info')).toBe(false);
		expect(tab().findAll('input[readonly]')).toEqual([]);
		// The question about unsaved changes depends on this
		form.streamInfo.schedule_enabled = true;
		expect(form.changedSections.has('stream-info')).toBe(true);
		form.streamInfo.files_enabled = form.streamInfo.web_enabled = true;
		await flushPromises();
		expect(tab().text()).toContain('Save to get the address');
		const values = () => tab().findAll('input').map(input => input.element.value);
		expect(values()).toContain('/data/stream-info');
		expect(values()).toContain('/data/stream-info/schedule.json');

		const saved = { ...streamInfo, files_enabled: true, web_enabled: true, schedule_enabled: true };
		mocks.kyGet.mockResolvedValue({ ...settings, stream_info: { ...saved, key: 'old' } });
		await form.saveSettings();
		await flushPromises();
		expect(mocks.kyPost).toHaveBeenLastCalledWith('settings', { json: expect.objectContaining({ stream_info: saved }) });
		expect(values()).toContain(`${window.location.origin}/api/stream-info?key=••••••••`);
		await tab().find('.v-input__append .v-icon').trigger('click');
		expect(values()).toContain(`${window.location.origin}/api/stream-info?key=old`);

		vi.stubGlobal('confirm', () => true);
		mocks.kyPost.mockResolvedValue({ key: 'new' });
		await findBtnByText(wrapper, 'New address').trigger('click');
		await flushPromises();
		expect(values()).toContain(`${window.location.origin}/api/stream-info?key=new`);
		expect(form.changedSections.has('stream-info')).toBe(false);
	});

	it('lists every value of the guide, and a click adds it to the text', async () => {
		mocks.kyGet.mockResolvedValue({ twitch: {}, youtube: {}, local_media: {}, stream_info: { files_enabled: true, template: 'Now:' } });
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		const guide = readFileSync(path.join(import.meta.dirname, '../../docs/src/integrations/stream-info.md'), 'utf8');
		const names = [...guide.matchAll(/^\| `([\w-]+)` \|/gm)].map(([, name]) => name).filter(name => name !== 'now-playing');
		expect(form.templateValues.map(([name]) => name)).toEqual(names);

		await findBtnByText(wrapper, '{{title}}').trigger('click');
		await findBtnByText(wrapper, '{{next-at}}').trigger('click');
		expect(form.streamInfo.template).toBe('Now: {{title}} {{next-at}}');
		expect(form.changedSections.has('stream-info')).toBe(true);

		form.streamInfo.template = 'x'.repeat(295);
		form.addTemplateValue('title');
		expect(form.streamInfo.template).toBe('x'.repeat(295));
	});
});

describe('Settings.vue search', () => {
	it('opens the tab of a match, highlights it and only dims the rest', async () => {
		mocks.kyGet.mockResolvedValue({ twitch: {}, youtube: {}, local_media: {}, obs: { fallback_enabled: false }, notifications: { discord_enabled: false } });
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		const search = async text => {
			await wrapper.find('[role="searchbox"]').setValue(text);
			await flushPromises();
			return wrapper.findAll('.setting-item--match').map(item => item.text());
		};
		expect(form.tab).toBe('playback');

		// Only shown once the switch is on, so the switch is found instead
		expect(await search('WEBHOOK url')).toEqual([expect.stringContaining('Send messages to Discord')]);
		expect(form.tab).toBe('notifications');
		expect(wrapper.find('.tab--match').text()).toBe('Notifications');
		expect(wrapper.find('[role="status"]').text()).toBe('1 matching setting in Notifications');
		const dimmed = wrapper.findAll('.setting-item--dimmed');
		expect(dimmed.length).toBeGreaterThan(20);
		expect(wrapper.find('.setting-item--dimmed input[type="checkbox"]').attributes('disabled')).toBeUndefined();

		// Other tabs can still be opened during a search
		form.tab = 'updates';
		await flushPromises();
		expect(form.tab).toBe('updates');

		expect(await search('no such thing')).toEqual([]);
		expect(wrapper.find('[role="status"]').text()).toBe('No setting found');
		expect(wrapper.find('.setting-item--dimmed').exists()).toBe(false);

		await search('cookies');
		expect(form.tab).toBe('youtube-access');
		await search('');
		expect(wrapper.find('.setting-item--match, .setting-item--dimmed, .tab--dimmed').exists()).toBe(false);
	});
});

describe('Settings.vue unsaved changes', () => {
	it('marks the tabs that changed or miss a value, and says so next to the save button', async () => {
		mocks.kyGet.mockResolvedValue({
			twitch: { title_replacement: 'T', enabled: false, client_id: 'a', client_secret: 'b' }, youtube: {}, local_media: {}, password_enabled: true,
			use_random_playlist: true, use_entire_random_playlist: false, max_video_quality: 1080, prefetch_queue_amount: 1,
			obs: { fallback_enabled: false, fallback_scene: '' }, notifications: { discord_enabled: false, discord_webhook_url: '' },
		});
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		const marks = () => wrapper.findAll('.v-tab').filter(tab => tab.find('[aria-label]').exists())
			.map(tab => `${tab.text()}: ${tab.find('[aria-label]').attributes('aria-label')}`);
		const saveBar = () => wrapper.find('.save-bar').text();
		expect(marks()).toEqual([]);

		form.updateCheckEnabled = false;
		form.obs.fallback_enabled = true;
		await flushPromises();
		expect(marks()).toEqual(['Stream Automation: A value is missing', 'Updates: Unsaved changes']);
		expect(saveBar()).toContain('A value is missing under Stream Automation');
		expect(form.canSave).toBe(false);

		form.obs.fallback_scene = 'Broken';
		await flushPromises();
		expect(marks()).toEqual(['Stream Automation: Unsaved changes', 'Updates: Unsaved changes']);
		expect(saveBar()).toContain('Unsaved changes');
		expect(form.canSave).toBe(true);
	});

	it('saves the beta versions switch', async () => {
		mocks.kyGet.mockResolvedValue({
			twitch: { title_replacement: 'T', enabled: false, client_id: 'a', client_secret: 'b' }, youtube: {}, local_media: {}, password_enabled: true,
			use_random_playlist: true, use_entire_random_playlist: false, max_video_quality: 1080, prefetch_queue_amount: 1, update_check_beta: false,
		});
		mocks.kyPost.mockResolvedValue({});
		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		const form = wrapper.vm.$.setupState;
		expect(form.updateCheckBeta).toBe(false);
		expect(form.canSave).toBe(false);

		form.updateCheckBeta = true;
		await flushPromises();
		expect(form.canSave).toBe(true);
		await form.saveSettings();
		expect(mocks.kyPost.mock.calls.at(-1)[1].json.update_check_beta).toBe(true);
	});
});

describe('Settings.vue sign-in window', () => {
	it('only accepts the result from its own origin', async () => {
		mocks.kyGet.mockResolvedValue({ twitch: { client_id: 'id', client_secret: 'secret' }, youtube: {}, local_media: {} });
		const authWindow = Object.assign(new EventTarget(), { close: vi.fn(), closed: false });
		vi.spyOn(window, 'open').mockReturnValue(authWindow);

		const wrapper = await mountWithVuetify(Settings);
		await flushPromises();
		wrapper.vm.$.setupState.openAuth('twitch');
		expect(window.open).toHaveBeenCalledWith('/auth/connect/twitch', 'authWindow');

		const send = origin => {
			const event = new Event('message');
			Object.assign(event, { source: authWindow, origin, data: { status: 200, message: 'Connected' } });
			window.dispatchEvent(event);
		};
		send('https://id.twitch.tv');
		expect(authWindow.close).not.toHaveBeenCalled();
		send(window.location.origin);
		expect(authWindow.close).toHaveBeenCalledTimes(1);
		authWindow.closed = true;
		window.open.mockRestore();
	});
});

describe('Videos.vue scan listeners', () => {
	const listeners = () => ['scan_start', 'scan_progress', 'scan_complete'].map(event => mocks.socketListeners.get(event)?.size ?? 0);

	it('removes its own listeners on unmount and leaves others alone', async () => {
		mocks.kyGet.mockResolvedValue([]);
		const other = vi.fn();
		mocks.socket.on('scan_complete', other);

		const wrapper = await mountWithVuetify(Videos);
		await flushPromises();
		expect(listeners()).toEqual([1, 1, 2]);
		wrapper.unmount();
		expect(listeners()).toEqual([0, 0, 1]);
	});

	it('adds none when it is closed before its first requests are answered', async () => {
		mocks.kyGet.mockResolvedValue([]);
		(await mountWithVuetify(Videos)).unmount();
		await flushPromises();
		expect(listeners()).toEqual([0, 0, 0]);
	});
});

describe('Videos.vue deleting several videos', () => {
	it('names the videos that stay and the reason', async () => {
		const videos = ['One', 'Two', 'Three'].map(title => ({ id: title, title }));
		mocks.kyGet.mockImplementation(async route => (route === 'videos' ? videos : {}));
		mocks.kyPost.mockImplementation(async route => { if (!route.includes('Two')) throw new Error('Still in a playlist.'); });
		const wrapper = await mountWithVuetify(Videos);
		await flushPromises();
		const view = wrapper.vm.$.setupState;
		view.selectedVideoIds = videos.map(({ id }) => id);
		view.openBulkDeleteDialog();
		await view.confirmDelete();
		expect(view.snackbarText).toBe('Deleted 1 of 3 videos. Failed: One, Three. Still in a playlist.');
	});
});

describe('Dashboard.vue with damaged entries', () => {
	it('renders, and adds up the length of the remaining videos', async () => {
		const video = { id: 'vid-1', title: 'Sample Video', length: 125 };
		mocks.kyGet.mockImplementation(url => url === 'queue' ? { current_video: false, items: [false, null, video] } : { items: [false, null, video] });
		mocks.asyncEmit.mockResolvedValue({});

		// Wide enough to show both lists
		window.happyDOM.setViewport({ width: 1920 });
		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		expect(wrapper.text()).toContain('3 videos · 2 min');
		// Queue positions count every entry, the history only shows real ones
		expect([wrapper.findAll('.slot').length, wrapper.findAll('.row').length]).toEqual([3, 1]);
		window.happyDOM.setViewport({ width: 1024 });
	});

	it('shows one list at a time on narrow windows', async () => {
		mocks.kyGet.mockImplementation(() => ({ current_video: {}, items: [] }));
		mocks.asyncEmit.mockResolvedValue({});
		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();
		expect(wrapper.text()).toContain('Nothing is planned after this.');
		expect(wrapper.text()).not.toContain('The history is empty.');
		await findBtnByText(wrapper, 'History').trigger('click');
		await flushPromises();
		expect(wrapper.text()).toContain('The history is empty.');
	});
});

describe('Dashboard.vue planned random videos', () => {
	it('lists them after the queue with their times, but not as a part of it', async () => {
		const video = (id, length) => ({ id, title: id, length, game: { title: 'Celeste' } });
		const planned = { count: 11, items: Array.from({ length: 10 }, (_, i) => video(`random-${i}`, 600)) };
		mocks.kyGet.mockImplementation(() => ({ current_video: { id: 'now', play_id: 'p', length: 60 }, items: [video('queued', 300)], planned }));
		mocks.asyncEmit.mockResolvedValue({ playerActive: true });
		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();

		const list = wrapper.find('.planned');
		const rows = list.findAll('.slot');
		expect(rows).toHaveLength(10);
		expect(rows[0].text()).toContain('Random');
		expect(list.text()).toContain('And 1 more random video');
		const end = text => text.match(/to (\d\d:\d\d)/)[1];
		expect(rows[0].find('time').text().slice(0, 5)).toBe(end(wrapper.find('.slot time').text()));
		expect(list.findAll('button')).toEqual([]);
		expect(wrapper.find('.dash-head').text()).toContain('1 video · 5 min');

		// The queue runs empty
		mocks.triggerSocketEvent('queue_history_update', { queue: { current_video: {}, items: [] }, history: { items: [] } });
		await flushPromises();
		expect(wrapper.find('.planned').exists()).toBe(true);
		expect(wrapper.text()).not.toContain('Nothing is planned after this.');

		mocks.triggerSocketEvent('plan_update', { count: 0, items: [] });
		await flushPromises();
		expect(wrapper.find('.planned').exists()).toBe(false);
		expect(wrapper.text()).toContain('Nothing is planned after this.');
	});
});

describe('Dashboard.vue star banner', () => {
	const open = async (played, star_prompt_seen) => {
		const items = Array.from({ length: played }, (_, i) => ({ id: `vid-${i}`, title: 'Sample Video' }));
		mocks.kyGet.mockImplementation(url => ({ queue: { current_video: {}, items: [] }, history: { items }, settings: { star_prompt_seen } })[url]);
		mocks.asyncEmit.mockResolvedValue({});
		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();
		return wrapper;
	};
	const question = 'A star on GitHub helps others find it. We only ask once.';

	it('asks for a star after a few videos, and never again after the answer', async () => {
		expect((await open(4, false)).text()).not.toContain(question);
		expect((await open(5, true)).text()).not.toContain(question);

		for (const answer of ['No thanks', 'Star on GitHub']) {
			mocks.kyPost.mockClear();
			const wrapper = await open(5, false);
			expect(wrapper.text()).toContain(question);
			await findBtnByText(wrapper, answer).trigger('click');
			expect(wrapper.text()).not.toContain(question);
			await flushPromises();
			expect(mocks.kyPost).toHaveBeenCalledWith('settings', { json: { star_prompt_seen: true } });
		}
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
		playBtn: findBtnByText(wrapper, 'Play') ?? findBtnByText(wrapper, 'Pause'),
		skipBtn: findBtnByText(wrapper, 'Skip'),
		refreshBtn: findBtnByText(wrapper, 'Refresh'),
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

	it('says that the next video is being prepared until the skip happens', async () => {
		mockDashboardInit({ currentVideo: activeVideo, playerActive: true });
		const wrapper = await mountWithVuetify(Dashboard);
		await flushPromises();
		const notice = () => document.body.textContent.includes('Pre-loading next video. Please wait.');

		await getControls(wrapper).skipBtn.trigger('click');
		await flushPromises();
		expect(notice()).toBe(false);

		mocks.triggerSocketEvent('skip_preparing', true);
		await flushPromises();
		expect(notice()).toBe(true);

		mocks.triggerSocketEvent('skip_preparing', false);
		await flushPromises();
		expect(wrapper.findAllComponents(components.VSnackbar).some(bar => bar.props('modelValue'))).toBe(false);
	});

	it('clears loading via the 20s safety timeout if no player update arrives', async () => {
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

		await vi.advanceTimersByTimeAsync(20_000);
		await flushPromises();

		expect(skipBtn.props('loading')).toBe(false);
		expect(refreshBtn.props('loading')).toBe(false);
		expect(slider.props('disabled')).toBe(false);
	});
});
