import { afterEach, describe, expect, it, vi } from 'vitest';

import { getPassword, savePassword } from '@/password';

const deleteCookie = () => { document.cookie = 'password=; path=/; max-age=0'; };

describe('password cookie', () => {
	afterEach(deleteCookie);

	it.each(['pass; word=1 %41"+&', ' пароль 🔑 '])('returns %j unchanged', password => {
		savePassword(password);
		expect(getPassword()).toBe(password);
	});

	it('treats a malformed cookie as no password', () => {
		document.cookie = 'password=100%; path=/';
		expect(getPassword()).toBe('');
	});
});

describe('playerKey', () => {
	afterEach(() => window.history.replaceState(null, '', '/'));

	it.each([
		['/video?key=abc_-1', 'abc_-1'],
		['/video/?key=abc', 'abc'],
		['/video', ''],
		['/videos?key=abc', ''],
		['/?key=abc', ''],
	])('of %s is %j', async (address, key) => {
		window.history.replaceState(null, '', address);
		vi.resetModules();
		expect((await import('@/password')).playerKey).toBe(key);
	});
});
