export function chunkItems(items, size) {
	return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

// Runs fn once, `wait` ms after the last call
export function debounce(fn, wait) {
	let timer;
	return (...args) => {
		clearTimeout(timer);
		timer = setTimeout(fn, wait, ...args);
	};
}

// Touch screens have no hover, so whatever only shows on hover needs another way there
export const canHover = !window.matchMedia('(hover: none)').matches;
