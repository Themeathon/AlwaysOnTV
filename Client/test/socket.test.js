import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ ioCalls: [] }));

vi.mock('socket.io-client', async () => {
	const { default: Emitter } = await import('node:events');
	const socket = new Emitter();
	socket.off = (event, handler) => handler ? socket.removeListener(event, handler) : socket.removeAllListeners(event);
	// Answers come from the server, never from emit itself
	const receive = socket.emit.bind(socket);
	socket.emit = vi.fn();
	mocks.receive = receive;
	return { io: (...args) => { mocks.ioCalls.push(args); return socket; } };
});

import { asyncEmit, socket } from '@/socket';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('connects to the page\'s own origin', () => {
	expect(mocks.ioCalls).toEqual([[{ auth: expect.any(Function) }]]);
});

describe('asyncEmit', () => {
	it('resolves with the answer, clears its timeout and keeps other listeners', async () => {
		const other = vi.fn();
		socket.on('question', other);

		const answer = asyncEmit('question', 1);
		expect(socket.emit).toHaveBeenCalledWith('question', 1);
		mocks.receive('question', 'yes');

		await expect(answer).resolves.toBe('yes');
		expect(vi.getTimerCount()).toBe(0);
		mocks.receive('question', 'again');
		expect(other).toHaveBeenCalledTimes(2);
		expect(socket.listenerCount('question')).toBe(1);
		socket.off('question', other);
	});

	it('answers concurrent calls', async () => {
		const answers = Promise.all([asyncEmit('question'), asyncEmit('question')]);
		mocks.receive('question', 'yes');
		await expect(answers).resolves.toEqual(['yes', 'yes']);
	});

	it('rejects with an Error when no answer comes, and stops listening', async () => {
		const answer = asyncEmit('question').catch(error => error);
		await vi.advanceTimersByTimeAsync(1000);
		expect(await answer).toBeInstanceOf(Error);
		expect(socket.listenerCount('question')).toBe(0);
	});
});
