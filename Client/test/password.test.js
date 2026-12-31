import { afterEach, describe, expect, it } from 'vitest';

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
