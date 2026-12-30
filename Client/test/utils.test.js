import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import emitter from '@/event-bus';
import { getPassword, savePassword } from '@/password';
import { chunkItems, debounce } from '@/utils';

describe('chunkItems', () => {
	it('splits into groups with the rest at the end', () => {
		expect(chunkItems([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
		expect(chunkItems([], 2)).toEqual([]);
	});
});

describe('debounce', () => {
	beforeEach(() => { vi.useFakeTimers(); });
	afterEach(() => { vi.useRealTimers(); });

	it('runs once after the last call, with its arguments, and can run again', () => {
		const fn = vi.fn();
		const debounced = debounce(fn, 500);
		debounced('a');
		vi.advanceTimersByTime(499);
		debounced('b');
		vi.advanceTimersByTime(499);
		expect(fn).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(fn.mock.calls).toEqual([['b']]);
		debounced('c');
		vi.advanceTimersByTime(500);
		expect(fn).toHaveBeenCalledTimes(2);
	});
});

describe('password cookie', () => {
	afterEach(() => { document.cookie = 'password=; max-age=0; path=/'; });

	it('is empty when not set and survives special characters', () => {
		expect(getPassword()).toBe('');
		document.cookie = 'other_password=x; path=/';
		expect(getPassword()).toBe('');
		for (const password of ['simple', 'a; b=c %41"+&', 'pässwörd 😀', '{"a":1}']) {
			savePassword(password);
			expect(getPassword()).toBe(password);
		}
	});
});

describe('event bus', () => {
	it('calls every listener with all arguments until it is removed', () => {
		const a = vi.fn();
		const b = vi.fn(() => emitter.$off('event', b));
		emitter.$on('event', b);
		emitter.$on('event', a);
		emitter.$emit('event', 1, 2);
		emitter.$emit('event', 3);
		emitter.$off('event', a);
		emitter.$emit('event', 4);
		emitter.$emit('nobody listens');
		expect(a.mock.calls).toEqual([[1, 2], [3]]);
		expect(b).toHaveBeenCalledTimes(1);
	});
});
