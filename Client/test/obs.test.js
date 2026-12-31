import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	const listeners = new Map();
	return {
		listeners,
		socket: {
			emit: vi.fn(),
			on: (event, handler) => listeners.set(event, handler),
			off: event => listeners.delete(event),
		},
	};
});
vi.mock('@/socket', () => ({ socket: mocks.socket }));

import { controlObs } from '@/obs';

const MINUTE = 60_000;
const settings = {
	restart_enabled: true, restart_minutes: 90, restart_pause_seconds: 60, restart_wait_enabled: false, restart_max_wait_minutes: 60,
	auto_start_enabled: false, fallback_enabled: true, fallback_scene: 'Broken', auto_resolve_enabled: false, incident: null,
};
const incident = { scene: 'TV', since: 1 };
const onResolved = vi.fn();
const onRestarted = vi.fn();
const obsEvent = name => window.dispatchEvent(new CustomEvent(name));
// Goes offline like OBS does, with or without someone asking for it
const goOffline = asked => {
	if (asked) obsEvent('obsStreamingStopping');
	obs.streaming = false;
	obsEvent('obsStreamingStopped');
};
const goLive = () => {
	obs.streaming = true;
	obsEvent('obsStreamingStarted');
};
const streamReports = () => mocks.socket.emit.mock.calls.filter(([event]) => event === 'obs_stream').map(([, report]) => report);
const sendState = state => mocks.listeners.get('obs_state')({ ...settings, ...state });
const wait = ms => vi.advanceTimersByTimeAsync(ms);

let obs;
let control;
const open = async state => {
	control = controlObs({ onResolved, onRestarted });
	sendState(state);
	await wait(0);
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	localStorage.clear();
	obs = {
		level: 5,
		streaming: true,
		scene: 'TV',
		getControlLevel: callback => callback(obs.level),
		getStatus: callback => callback({ streaming: obs.streaming }),
		getScenes: callback => callback(['TV', 'Broken']),
		getCurrentScene: callback => callback({ name: obs.scene }),
		setCurrentScene: vi.fn(name => { obs.scene = name; }),
		startStreaming: vi.fn(),
		stopStreaming: vi.fn(),
	};
	window.obsstudio = obs;
});

afterEach(() => {
	control?.stop();
	delete window.obsstudio;
	vi.useRealTimers();
});

it('does nothing outside OBS', () => {
	delete window.obsstudio;
	expect(controlObs({ onResolved })).toBeNull();
});

it('reports its permission and the scenes', async () => {
	await open();
	expect(mocks.socket.emit).toHaveBeenCalledWith('obs_player', { level: 5, scenes: ['TV', 'Broken'] });
});

it('restarts the stream again and again, each time only after it was completely off', async () => {
	await open();
	for (let round = 1; round <= 2; round++) {
		await wait(89 * MINUTE);
		expect(obs.stopStreaming).toHaveBeenCalledTimes(round - 1);
		await wait(2 * MINUTE);
		expect(obs.stopStreaming).toHaveBeenCalledTimes(round);

		// A stream delay keeps it live for a while; asking twice would cut that off
		await wait(5 * MINUTE);
		expect(obs.stopStreaming).toHaveBeenCalledTimes(round);
		expect(obs.startStreaming).toHaveBeenCalledTimes(round - 1);

		obs.streaming = false;
		await wait(55_000);
		expect(obs.startStreaming).toHaveBeenCalledTimes(round - 1);
		await wait(15_000);
		expect(obs.startStreaming).toHaveBeenCalledTimes(round);
		obs.streaming = true;
		await wait(5000);
	}
});

it('keeps the uptime and an unfinished restart when the page reloads', async () => {
	await open();
	await wait(80 * MINUTE);
	control.stop();
	await open();
	await wait(11 * MINUTE);
	expect(obs.stopStreaming).toHaveBeenCalledTimes(1);

	control.stop();
	obs.streaming = false;
	await open();
	await wait(70_000);
	expect(obs.startStreaming).toHaveBeenCalledTimes(1);
});

it('retries a failed start, but not forever', async () => {
	await open();
	await wait(91 * MINUTE);
	obs.streaming = false;
	await wait(60 * MINUTE);
	const starts = obs.startStreaming.mock.calls.length;
	expect(starts).toBeGreaterThan(1);
	expect(starts).toBeLessThan(12);
	await wait(60 * MINUTE);
	expect(obs.startStreaming).toHaveBeenCalledTimes(starts);
});

it('never starts a stream that the user stopped, and counts anew after it', async () => {
	await open();
	await wait(80 * MINUTE);
	obs.streaming = false;
	await wait(20 * MINUTE);
	obs.streaming = true;
	await wait(80 * MINUTE);
	expect(obs.startStreaming).not.toHaveBeenCalled();
	expect(obs.stopStreaming).not.toHaveBeenCalled();
});

it.each([
	['it is turned off', { restart_enabled: false }, 5],
	['the page has no full access', {}, 4],
])('does not restart when %s', async (name, state, level) => {
	obs.level = level;
	await open(state);
	await wait(48 * 60 * MINUTE);
	expect(obs.stopStreaming).not.toHaveBeenCalled();
});

describe('waiting for the end of the video', () => {
	const waiting = { restart_wait_enabled: true };

	it('restarts at the next video end and shows that video from the beginning', async () => {
		await open(waiting);
		await wait(80 * MINUTE);
		await control.videoEnded();
		await wait(30 * MINUTE);
		expect(obs.stopStreaming).not.toHaveBeenCalled();

		await control.videoEnded();
		expect(obs.stopStreaming).toHaveBeenCalledTimes(1);
		await control.videoEnded();
		expect(obs.stopStreaming).toHaveBeenCalledTimes(1);

		goOffline(true);
		await wait(70_000);
		expect(obs.startStreaming).toHaveBeenCalledTimes(1);
		goLive();
		expect(onRestarted).toHaveBeenCalledTimes(1);
		await wait(80 * MINUTE);
		expect(obs.stopStreaming).toHaveBeenCalledTimes(1);
	});

	it('does not wait forever', async () => {
		await open(waiting);
		await wait(149 * MINUTE);
		expect(obs.stopStreaming).not.toHaveBeenCalled();
		await wait(2 * MINUTE);
		expect(obs.stopStreaming).toHaveBeenCalledTimes(1);
		goOffline(true);
		await wait(70_000);
		goLive();
		expect(onRestarted).not.toHaveBeenCalled();
	});
});

describe('a stream that ends', () => {
	const autoStart = { restart_enabled: false, auto_start_enabled: true };

	it('by itself is reported and started again, every time', async () => {
		await open(autoStart);
		for (let round = 1; round <= 2; round++) {
			await wait(10_000);
			goOffline(false);
			await wait(20_000);
			expect(obs.startStreaming).toHaveBeenCalledTimes(round);
			goLive();
			await wait(10_000);
			expect(streamReports()).toEqual(Array(round).fill(['ended', 'back']).flat());
		}
	});

	it('for good is reported after ten minutes of trying', async () => {
		await open(autoStart);
		await wait(10_000);
		goOffline(false);
		// A failed start ends with the same event
		for (let i = 0; i < 30; i++) {
			await wait(MINUTE);
			obsEvent('obsStreamingStopped');
		}
		expect(streamReports()).toEqual(['ended', 'failed']);
		expect(obs.startStreaming.mock.calls.length).toBeLessThan(12);
	});

	it.each([
		['because the user stopped it', autoStart, () => goOffline(true), []],
		['while the feature is off', { auto_start_enabled: false }, () => goOffline(false), ['ended']],
		['and is stopped by the user before it is back', autoStart, () => { goOffline(false); obsEvent('obsStreamingStopping'); }, ['ended']],
		['because OBS is closed', autoStart, () => { obsEvent('obsExit'); goOffline(false); }, []],
	])('%s stays off', async (name, state, end, reports) => {
		await open(state);
		await wait(10_000);
		end();
		await wait(30 * MINUTE);
		expect(obs.startStreaming).not.toHaveBeenCalled();
		expect(streamReports()).toEqual(reports);
	});
});

it.each([
	['only during an incident', { auto_resolve_enabled: true }, 0],
	['only when turned on', { incident }, 0],
	['when both is true', { incident, auto_resolve_enabled: true }, 1],
])('resolves by itself when videos play: %s', async (name, state, times) => {
	await open(state);
	control.videosPlay();
	expect(mocks.socket.emit.mock.calls.filter(([event]) => event === 'obs_resolve')).toHaveLength(times);
});

it('shows the fallback scene and returns once the server says it is resolved', async () => {
	await open();
	await control.showFallbackScene();
	expect(obs.scene).toBe('Broken');
	expect(mocks.socket.emit).toHaveBeenCalledWith('obs_stuck', 'TV');

	// Sent before the server heard about the problem
	sendState();
	expect(obs.scene).toBe('Broken');

	sendState({ incident });
	sendState();
	expect(obs.scene).toBe('TV');
	expect(onResolved).toHaveBeenCalledTimes(1);
});

it('returns also when the page was reloaded during the incident', async () => {
	obs.scene = 'Broken';
	await open({ incident });
	expect(obs.setCurrentScene).not.toHaveBeenCalled();
	sendState();
	expect(obs.scene).toBe('TV');
});

it.each([
	['it is turned off', () => sendState({ fallback_enabled: false })],
	['no scene is set', () => sendState({ fallback_scene: '' })],
	['OBS has no such scene', () => sendState({ fallback_scene: 'Brokn' })],
	['the player is not on air', () => window.dispatchEvent(new CustomEvent('obsSourceActiveChanged', { detail: { active: false } }))],
])('stays on the scene when %s', async (name, change) => {
	await open();
	change();
	await control.showFallbackScene();
	expect(obs.setCurrentScene).not.toHaveBeenCalled();
	expect(mocks.socket.emit).not.toHaveBeenCalledWith('obs_stuck', expect.anything());
});
