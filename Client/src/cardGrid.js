import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { useTouch } from '@/touch';
import { chunkItems } from '@/utils';

const GAP = 16;
// Phones scroll through longer pages instead of turning many tiny ones
const PHONE_WIDTH = 560;
const PHONE_GAP = 8;
const PHONE_PAGE_SIZE = 24;
// The visible buttons below each card on touch screens
const TOUCH_ACTIONS = 52;

// The largest cards that still fit two full rows, a little smaller if that fills the width.
// Too little height for two rows shows one, never a cut-off second one.
// min and max: card width, ratio: width / height of the picture, info: height below the picture
export function fitCards({ width, height }, { min, max, ratio, info, phoneColumns }) {
	if (width < PHONE_WIDTH) {
		return {
			cardWidth: Math.floor((width - PHONE_GAP * (phoneColumns - 1)) / phoneColumns),
			columns: phoneColumns,
			rows: PHONE_PAGE_SIZE / phoneColumns,
			gap: PHONE_GAP,
		};
	}

	const widthFor = rows => Math.floor(Math.min(max, width, ((height + GAP) / rows - GAP - info) * ratio));
	const largest = widthFor(2) >= min ? widthFor(2) : Math.max(min, widthFor(1));
	const columnsOf = cardWidth => (width + GAP) / (cardWidth + GAP);
	const columns = Math.min(Math.ceil(columnsOf(largest)), Math.floor(columnsOf(min)));
	const cardWidth = Math.min(largest, Math.floor((width + GAP) / columns - GAP));

	return {
		cardWidth,
		columns,
		rows: Math.max(1, Math.floor((height + GAP) / (cardWidth / ratio + info + GAP))),
		gap: GAP,
	};
}

// Splits the items into pages that fill the element `area` without scrolling
export function useCardGrid(items, options) {
	const area = ref(null);
	const page = ref(1);
	// Until the element is measured
	const size = ref({ width: 1200, height: 600 });

	const setSize = (width, height) => {
		if (width && height) size.value = { width, height };
	};
	const observer = new ResizeObserver(([{ contentRect }]) => setSize(contentRect.width, contentRect.height));
	watch(area, element => {
		observer.disconnect();
		if (!element) return;

		// The observer answers after the first frame, which would show cards of the wrong size
		const { paddingLeft, paddingTop, paddingBottom } = getComputedStyle(element);
		setSize(element.clientWidth - 2 * parseFloat(paddingLeft), element.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom));
		observer.observe(element);
	});
	onBeforeUnmount(() => observer.disconnect());

	const isTouch = useTouch();
	const layout = computed(() => fitCards(size.value, { ...options, info: options.info + (isTouch.value ? TOUCH_ACTIONS : 0) }));
	const pages = computed(() => chunkItems(items.value, layout.value.columns * layout.value.rows));
	watch(pages, ({ length }) => {
		page.value = Math.min(page.value, Math.max(1, length));
	});

	watch(page, () => {
		if (area.value) area.value.scrollTop = 0;
	});

	return {
		area,
		page,
		pageCount: computed(() => pages.value.length),
		pageItems: computed(() => pages.value[page.value - 1] ?? []),
		gridStyle: computed(() => ({
			gap: `${layout.value.gap}px`,
			gridTemplateColumns: `repeat(${layout.value.columns}, ${layout.value.cardWidth}px)`,
		})),
		// On touch screens the buttons line up at the bottom instead
		infoStyle: computed(() => isTouch.value ? undefined : { height: `${options.info}px` }),
	};
}
