import { computed, onBeforeUnmount, ref, watch } from 'vue';

// Further than this is a drag and not a click
const START_DISTANCE = 5;
// Rows slide to their new place. Until they arrive, the one under the mouse is not the one meant.
const SETTLE = 160;
const MIN_MOVE = 4;
// Close to the upper or lower edge the list scrolls along
const EDGE = 60;
const SCROLL_SPEED = 10;
// Around the list, so the first and the last place are easy to reach
const TOLERANCE = 60;

// Moves rows with the mouse, as on YouTube. Not the browser's own drag and drop: that decides about the mouse
// pointer itself and hangs a copy of the row on it.
// `rows` is the list as it would be after letting go; `save` gets the old and the new index.
export function useRowDrag(items, save) {
	const dragged = ref(null);
	// Where the row would go, or null away from the list
	const target = ref(null);
	let pressed = null;
	let lastChange = { time: 0, y: 0 };
	let isSaving = false;
	let frame = null;

	const rows = computed(() => {
		const list = items.value.map((item, from) => ({ item, from }));
		if (target.value !== null) list.splice(target.value, 0, ...list.splice(dragged.value, 1));
		return list;
	});

	const release = () => {
		cancelAnimationFrame(frame);
		for (const [event, handler] of Object.entries(handlers)) window.removeEventListener(event, handler);
		document.documentElement.classList.remove('is-dragging');
		pressed = null;
	};
	const reset = () => {
		release();
		isSaving = false;
		dragged.value = target.value = null;
	};

	const isInside = () => {
		const { left, right, top, bottom } = pressed.area.getBoundingClientRect();
		return pressed.x >= left && pressed.x <= right && pressed.y >= top - TOLERANCE && pressed.y <= bottom + TOLERANCE;
	};

	const update = () => {
		const { x, y, area, scroller } = pressed;
		const shown = [...area.querySelectorAll('[data-position]')];
		const row = y < shown[0].getBoundingClientRect().top ? shown[0]
			: y > shown.at(-1).getBoundingClientRect().bottom ? shown.at(-1)
				: document.elementFromPoint(x, y)?.closest('[data-position]');
		if (!row || !area.contains(row)) return;

		const position = Number(row.dataset.position);
		if (position === (target.value ?? dragged.value)) return;
		const top = y + scroller.scrollTop;
		if (Date.now() - lastChange.time < SETTLE || (target.value !== null && Math.abs(top - lastChange.y) < MIN_MOVE)) return;
		lastChange = { time: Date.now(), y: top };
		target.value = position;
	};

	const tick = () => {
		if (isInside()) {
			const { y, scroller } = pressed;
			const { top, bottom } = scroller.getBoundingClientRect();
			const direction = y < top + EDGE ? -1 : y > bottom - EDGE ? 1 : 0;
			if (direction) scroller.scrollBy({ top: direction * SCROLL_SPEED, behavior: 'instant' });
			update();
		} else {
			target.value = null;
		}
		frame = requestAnimationFrame(tick);
	};

	const handlers = {
		pointermove: event => {
			// Let go outside the window
			if (!event.buttons) { reset(); return; }
			Object.assign(pressed, { x: event.clientX, y: event.clientY });
			if (dragged.value !== null || Math.hypot(pressed.x - pressed.startX, pressed.y - pressed.startY) < START_DISTANCE) return;

			dragged.value = pressed.from;
			document.documentElement.classList.add('is-dragging');
			tick();
		},
		pointerup: async () => {
			if (dragged.value === null || target.value === null || target.value === dragged.value) { reset(); return; }
			release();
			// Keeps the new order on the page until the server has it
			isSaving = true;
			await save(dragged.value, target.value);
			reset();
		},
		pointercancel: reset,
		blur: reset,
		keydown: event => { if (event.key === 'Escape') reset(); },
	};

	// Also when the next video starts in the middle of a drag, which moves every position
	watch(items, reset);
	onBeforeUnmount(reset);

	// from: index in `items`, position: index in `rows`
	const dragRow = (from, position) => ({
		'data-position': position,
		'class': {
			'drag-row': true,
			'drag-source': dragged.value === from && target.value === null,
			'drag-preview': dragged.value === from && target.value !== null,
		},
		'onPointerdown': event => {
			if (isSaving || event.button !== 0 || event.pointerType === 'touch' || event.target.closest('button, a')) return;
			const scroller = event.currentTarget.closest('.v-virtual-scroll, .v-main__scroller');
			pressed = {
				from, scroller, area: event.currentTarget.closest('.timeline') ?? scroller,
				x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
			};
			for (const [name, handler] of Object.entries(handlers)) window.addEventListener(name, handler);
		},
	});

	return { rows, dragRow };
}
