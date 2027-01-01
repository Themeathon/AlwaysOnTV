export const REPO_URL = 'https://github.com/Themeathon/AlwaysOnTV';
export const GUIDE_URL = 'https://themeathon.github.io/AlwaysOnTV/';
export const GO_BACK_URL = `${GUIDE_URL}getting-started/updating.html#go-back-to-an-older-version`;

export const countVideos = count => `${count} ${count === 1 ? 'video' : 'videos'}`;
export const listTitles = titles => `${titles.slice(0, 3).join(', ')}${titles.length > 3 ? ` and ${titles.length - 3} more` : ''}`;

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
