import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextTick, ref } from 'vue';

import { fitCards, useCardGrid } from '@/cardGrid';

const GAMES = { min: 110, max: 200, ratio: 5 / 7, info: 80, phoneColumns: 3 };
const VIDEOS = { min: 180, max: 340, ratio: 16 / 9, info: 100, phoneColumns: 2 };

describe('fitCards', () => {
	it.each([GAMES, VIDEOS])('never cuts off a card, whatever the size of the window', options => {
		for (let width = 560; width <= 3800; width += 97) {
			for (let height = 260; height <= 2100; height += 83) {
				const { cardWidth, columns, rows } = fitCards({ width, height }, options);
				const used = { width: columns * (cardWidth + 16) - 16, height: rows * (cardWidth / options.ratio + options.info + 16) - 16 };
				expect(cardWidth).toBeGreaterThanOrEqual(options.min);
				expect(cardWidth).toBeLessThanOrEqual(options.max);
				expect(used.width).toBeLessThanOrEqual(width);
				expect(used.height).toBeLessThanOrEqual(height + 1);
			}
		}
	});

	it('makes the cards smaller to get a second row, and uses more rows on tall windows', () => {
		expect(fitCards({ width: 1268, height: 540 }, GAMES)).toMatchObject({ rows: 2 });
		expect(fitCards({ width: 1268, height: 540 }, GAMES).cardWidth).toBeLessThan(GAMES.max);
		expect(fitCards({ width: 1888, height: 1200 }, VIDEOS)).toEqual({ cardWidth: 340, columns: 5, rows: 3, gap: 16 });
	});

	it('shows one row of the smallest cards when there is no room at all', () => {
		expect(fitCards({ width: 600, height: 50 }, VIDEOS)).toEqual({ cardWidth: 180, columns: 3, rows: 1, gap: 16 });
	});

	it('fills the width of a phone and scrolls through 24 cards', () => {
		for (const options of [GAMES, VIDEOS]) {
			for (const width of [304, 344, 374, 414]) {
				const { cardWidth, columns, rows, gap } = fitCards({ width, height: 500 }, options);
				expect(columns * rows).toBe(24);
				expect(width - (columns * (cardWidth + gap) - gap)).toBeLessThan(columns);
			}
		}
	});
});

describe('useCardGrid', () => {
	let resize;
	const original = globalThis.ResizeObserver;
	beforeEach(() => {
		globalThis.ResizeObserver = class {
			constructor(callback) { resize = (width, height) => callback([{ contentRect: { width, height } }]); }
			observe() {}
			disconnect() {}
		};
	});
	afterEach(() => { globalThis.ResizeObserver = original; });

	it('splits the items into pages, and stays on a page that exists', async () => {
		const items = ref(Array.from({ length: 1500 }, (_, i) => i));
		let grid;
		const wrapper = mount({ setup() { grid = useCardGrid(items, VIDEOS); return { area: grid.area }; }, template: '<div ref="area" />' });
		resize(1888, 700);
		expect(grid.pageItems.value).toHaveLength(10);
		expect(grid.pageCount.value).toBe(150);

		grid.page.value = 150;
		items.value = items.value.slice(0, 13);
		await nextTick();
		expect(grid.page.value).toBe(2);
		expect(grid.pageItems.value).toEqual([10, 11, 12]);

		// Deleted or filtered away completely
		items.value = [];
		await nextTick();
		expect([grid.page.value, grid.pageItems.value]).toEqual([1, []]);
		wrapper.unmount();
	});
});
