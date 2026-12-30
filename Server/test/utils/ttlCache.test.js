import assert from 'node:assert/strict';
import { it } from 'node:test';

import TtlCache from '../../src/utils/TtlCache.js';

it('TtlCache expires entries, refreshes them on set, and frees expired ones', t => {
	t.mock.timers.enable({ apis: ['Date'] });
	const cache = new TtlCache(1000);
	cache.set('a', 1);
	cache.set('b', 2);
	t.mock.timers.tick(600);
	cache.set('a', 3);
	t.mock.timers.tick(600);
	assert.deepEqual([cache.get('a'), cache.has('b')], [3, false]);
	cache.set('c', 4);
	assert.deepEqual([...cache.entries.keys()], ['a', 'c']);
});
