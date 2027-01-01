import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
	const listeners = new Map();
	return {
		listeners,
		request: vi.fn(),
		asyncEmit: vi.fn(),
		socket: {
			emit: vi.fn(),
			on: (event, handler) => listeners.set(event, [...listeners.get(event) ?? [], handler]),
			off: (event, handler) => listeners.set(event, listeners.get(event).filter(other => other !== handler)),
		},
	};
});

vi.mock('@/socket', () => ({ socket: mocks.socket, asyncEmit: mocks.asyncEmit }));
vi.mock('@/ky', () => {
	const send = method => (...args) => {
		const answer = (async () => mocks.request(method, ...args))();
		answer.json = () => answer;
		return answer;
	};
	return { default: { get: send('GET'), put: send('PUT'), post: send('POST'), delete: send('DELETE') }, getErrorMessage: async error => error.message };
});

import * as player from '@/player';

const videos = (...lengths) => lengths.map((length, i) => ({ id: `v${i}`, title: `Video ${i}`, length }));
const server = { queue: {}, history: {} };
const receive = async (event, data) => {
	for (const handler of mocks.listeners.get(event) ?? []) handler(data);
	await flushPromises();
};
const position = (time, more) => receive('update_dashboard', { time, length: 600, isPlaying: true, ...more });
let wrapper;
const open = async () => {
	wrapper = mount({ setup() { player.usePlayer(); return () => null; } });
	await flushPromises();
};

beforeEach(() => {
	vi.useFakeTimers({ now: new Date(2027, 0, 1, 23, 0) });
	vi.clearAllMocks();
	server.queue = { current_video: { id: 'now', play_id: 'p1', length: 600 }, items: videos(1800, 3600, 60) };
	server.history = { items: [] };
	mocks.request.mockImplementation((method, route) => (method === 'GET' ? server[route] : undefined));
	mocks.asyncEmit.mockResolvedValue({ playerActive: true, progress: 0, length: 600 });
});
afterEach(() => {
	wrapper?.unmount();
	wrapper = undefined;
	vi.useRealTimers();
});

describe('lengths and times', () => {
	it('names short and unknown lengths', () => {
		expect([0, 59.6, 60, 3599, 3600, 90_000].map(player.short)).toEqual(['0 s', '59 s', '1 min', '59 min', '1 h 0 min', '25 h 0 min']);
		expect([45, 0, null, undefined].map(length => player.lengthOf({ length }))).toEqual(['45 s', 'Unknown length', 'Unknown length', 'Unknown length']);
		expect(player.lengthOf(null)).toBe('Unknown length');
	});

	it('reads the time the server writes', () => {
		const date = new Date(2027, 0, 1, 14, 5);
		expect(player.playedAt({ played_at: date.toUTCString() })).toBe('14:05');
		expect(player.playedAt({})).toBe('');
	});

	it('plans the queue behind the current video, with a heading for each day', async () => {
		await open();
		const [a, b, c] = server.queue.items;
		expect(player.schedule([a, null, b, c])).toEqual([
			{ start: '23:10', end: '23:40', day: 'Friday 1 January' },
			{ start: '23:40', end: '23:40', day: '' },
			{ start: '23:40', end: '00:40', day: '' },
			{ start: '00:40', end: '00:41', day: 'Saturday 2 January' },
		]);
	});

	it('keeps the times while the video plays, and moves them back while it is paused or after a seek', async () => {
		await open();
		const plan = () => player.schedule(server.queue.items);
		const before = plan();
		const first = before[0].start;
		for (let time = 1; time <= 120; time++) {
			await vi.advanceTimersByTimeAsync(1000);
			await position(time);
		}
		expect(plan()).toEqual(before);

		await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
		expect([first, plan()[0].start]).toEqual(['23:10', '23:15']);
		player.seek(0);
		expect(plan()[0].start).toBe('23:17');
	});
});

describe('loading', () => {
	it('starts over on every visit and leaves no listener or timer behind', async () => {
		for (let i = 0; i < 3; i++) {
			await open();
			expect([...mocks.listeners.values()].every(({ length }) => length === 1)).toBe(true);
			wrapper.unmount();
		}
		expect([...mocks.listeners.values()].flat()).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
		wrapper = undefined;
	});

	it('keeps the answers of an earlier visit out of the next one', async () => {
		let answer;
		mocks.asyncEmit.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
		await open();
		wrapper.unmount();
		mocks.asyncEmit.mockReturnValueOnce(new Promise(() => {}));
		await open();
		answer({ playerActive: true, progress: 99, length: 600 });
		await flushPromises();
		expect([player.progress.value, player.isWaiting.value]).toEqual([0, true]);
	});

	it('says what went wrong, and loads again once the server is back', async () => {
		mocks.request.mockRejectedValue(new Error('Server is down'));
		await open();
		expect(player.message).toMatchObject({ show: true, text: 'Server is down' });
		expect([player.isWaiting.value, player.isLoaded.value]).toEqual([false, false]);

		mocks.request.mockImplementation((method, route) => server[route]);
		await receive('connect');
		expect(player.queue.value.items).toHaveLength(3);
	});

	it('drops an answer that is older than the queue the server sent meanwhile', async () => {
		let answer;
		mocks.request.mockImplementation((method, route) => (route === 'queue' ? new Promise(resolve => { answer = resolve; }) : server.history));
		await open();
		await receive('queue_history_update', { queue: { current_video: {}, items: videos(10) }, history: { items: [null, { title: 'no id' }, ...videos(10)] } });
		answer(server.queue);
		await flushPromises();
		expect([player.queue.value.items.length, player.history.value.length]).toEqual([1, 1]);
	});

	it('loads the lists again when the next video starts', async () => {
		await open();
		await position(300);
		server.queue = { current_video: { id: 'next', play_id: 'p2', length: 1800 }, items: [] };
		await receive('next_video');
		expect([player.current.value.id, player.progress.value, player.length.value, player.isWaiting.value]).toEqual(['next', 0, 1800, true]);
		await position(0.5);
		expect(player.isWaiting.value).toBe(false);
	});
});

describe('seeking', () => {
	it('ignores positions from before the seek, but not for long', async () => {
		await open();
		await position(100);
		player.seek(400);
		expect(mocks.socket.emit).toHaveBeenCalledWith('set_video_time', 400);
		await position(100.3);
		expect([player.progress.value, player.isWaiting.value]).toEqual([400, true]);
		await position(400.2);
		expect([player.progress.value, player.isWaiting.value]).toEqual([400, false]);

		player.seek(20);
		await vi.advanceTimersByTimeAsync(1100);
		await position(401);
		expect([player.progress.value, player.isWaiting.value]).toEqual([401, false]);
	});

	it('does nothing without a player', async () => {
		mocks.asyncEmit.mockResolvedValue({ playerActive: false });
		await open();
		for (const action of [() => player.seek(5), player.skip, player.refresh, player.togglePlaying]) action();
		expect(mocks.socket.emit).not.toHaveBeenCalled();
		expect([player.progress.value, player.isWaiting.value]).toEqual([0, false]);
	});
});

it('ignores a second move until the first one is done', async () => {
	let answer;
	mocks.request.mockImplementation(() => new Promise(resolve => { answer = resolve; }));
	const first = player.move(0, 1);
	player.move(0, 1);
	await flushPromises();
	expect(mocks.request).toHaveBeenCalledTimes(1);

	answer();
	await first;
	player.move(0, 1);
	await flushPromises();
	expect(mocks.request).toHaveBeenCalledTimes(2);
	answer();
	await flushPromises();
});

describe('queueing several videos', () => {
	const queued = () => mocks.request.mock.calls.filter(([method]) => method === 'PUT').map(([, , { json }]) => json.videoId);

	it('sends one after the other, in order', async () => {
		let running = 0;
		mocks.request.mockImplementation(async () => {
			expect(++running).toBe(1);
			await Promise.resolve();
			running--;
		});
		await player.addVideos(videos(1, 2, 3));
		expect(queued()).toEqual(['v0', 'v1', 'v2']);
		expect(player.message.text).toBe('Successfully added 3 videos to queue.');
	});

	it('goes on after a failure and says which one it was', async () => {
		mocks.request.mockImplementation((method, route, { json }) => { if (json.videoId === 'v1') throw new Error('Not found'); });
		await player.addVideos(videos(1, 2, 3));
		expect(queued()).toEqual(['v0', 'v1', 'v2']);
		expect(player.message.text).toBe('Added 2 of 3 videos to queue. Failed: Video 1. Not found');
	});
});

it('closes the position dialog when the queue changes, but no dialog that was opened meanwhile', async () => {
	await open();
	Object.assign(player.dialog, { name: 'position', index: 2 });
	await receive('queue_history_update', { queue: server.queue, history: server.history });
	expect(player.dialog.name).toBe('');

	const adding = player.addVideo({ id: 'v1' });
	player.dialog.name = 'clear';
	await adding;
	expect(player.dialog.name).toBe('clear');
});
