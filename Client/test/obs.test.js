import { afterEach, beforeEach, expect, it, vi } from 'vitest';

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

const settings = {
	fallback_enabled: true, fallback_scene: 'Broken', auto_resolve_enabled: false, incident: null,
};
const incident = { scene: 'TV', since: 1 };
const onResolved = vi.fn();
const sendState = state => mocks.listeners.get('obs_state')({ ...settings, ...state });

let obs;
let control;
const open = async state => {
	control = controlObs({ onResolved });
	sendState(state);
	await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	obs = {
		level: 5,
		scene: 'TV',
		getControlLevel: callback => callback(obs.level),
		getScenes: callback => callback(['TV', 'Broken']),
		getCurrentScene: callback => callback({ name: obs.scene }),
		setCurrentScene: vi.fn(name => { obs.scene = name; }),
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
