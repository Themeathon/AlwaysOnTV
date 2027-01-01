import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { nextTick, ref } from 'vue';
import { createVuetify } from 'vuetify';

import { fitCards, useCardGrid } from '@/cardGrid';

const GAMES = { min: 110, max: 200, ratio: 5 / 7, info: 72, phoneColumns: 3 };
const VIDEOS = { min: 180, max: 340, ratio: 16 / 9, info: 96, phoneColumns: 2 };
const PLAYLISTS = { ...VIDEOS, info: 74 };

describe('fitCards', () => {
	// Every window size, in steps that meet all kinds of remainders
	const eachSize = (options, check) => {
		for (let width = 560; width <= 3800; width += 7) {
			for (let height = 260; height <= 2100; height += 13) check({ width, height }, fitCards({ width, height }, options));
		}
	};

	it.each([GAMES, VIDEOS, PLAYLISTS])('never cuts off a card, whatever the size of the window', options => {
		const problems = [];
		eachSize(options, ({ width, height }, { cardWidth, columns, rows }) => {
			const cardHeight = cardWidth / options.ratio + options.info;
			const fits = columns * (cardWidth + 16) - 16 <= width && rows * (cardHeight + 16) - 16 <= height;
			if (!fits || cardWidth < options.min || cardWidth > options.max) problems.push({ width, height, cardWidth, columns, rows });
		});
		expect(problems).toEqual([]);
	});

	it.each([GAMES, VIDEOS, PLAYLISTS])('shows two rows wherever the smallest cards allow it', options => {
		const lowest = 2 * (options.min / options.ratio + options.info) + 16;
		const problems = [];
		eachSize(options, (size, { rows }) => { if (size.height > lowest + 1 && rows < 2) problems.push(size); });
		expect(problems).toEqual([]);
	});

	it.each([GAMES, VIDEOS, PLAYLISTS])('fills the width, unless that takes cards smaller than the minimum or a row less', options => {
		const problems = [];
		eachSize(options, (size, { cardWidth, columns, rows }) => {
			const unused = size.width - (columns * (cardWidth + 16) - 16);
			const nextColumn = (size.width + 16) / (columns + 1) - 16;
			const canGrow = cardWidth < options.max && Math.max(2, rows) * ((cardWidth + 1) / options.ratio + options.info + 16) - 16 <= size.height;
			if (unused >= columns && (nextColumn >= options.min || canGrow)) problems.push({ ...size, cardWidth, columns, rows });
		});
		expect(problems).toEqual([]);
	});

	it('makes the cards smaller to get a second row, and uses more rows on tall windows', () => {
		expect(fitCards({ width: 1268, height: 540 }, GAMES)).toMatchObject({ rows: 2 });
		expect(fitCards({ width: 1268, height: 540 }, GAMES).cardWidth).toBeLessThan(GAMES.max);
		expect(fitCards({ width: 1888, height: 1200 }, VIDEOS)).toEqual({ cardWidth: 301, columns: 6, rows: 4, gap: 16 });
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
		const wrapper = mount({ setup() { grid = useCardGrid(items, VIDEOS); return { area: grid.area }; }, template: '<div ref="area" />' }, { global: { plugins: [createVuetify()] } });
		resize(1888, 700);
		expect(grid.pageItems.value).toHaveLength(12);
		expect(grid.pageCount.value).toBe(125);

		grid.page.value = 125;
		items.value = items.value.slice(0, 15);
		await nextTick();
		expect(grid.page.value).toBe(2);
		expect(grid.pageItems.value).toEqual([12, 13, 14]);

		// Deleted or filtered away completely
		items.value = [];
		await nextTick();
		expect([grid.page.value, grid.pageItems.value]).toEqual([1, []]);
		wrapper.unmount();
	});
});
