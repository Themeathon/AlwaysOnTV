if (typeof globalThis.ResizeObserver === 'undefined') {
	class ResizeObserver {
		observe() {}
		unobserve() {}
		disconnect() {}
	}

	globalThis.ResizeObserver = ResizeObserver;
	window.ResizeObserver = ResizeObserver;
}

if (typeof globalThis.IntersectionObserver === 'undefined') {
	class IntersectionObserver {
		observe() {}
		unobserve() {}
		disconnect() {}
		takeRecords() {
			return [];
		}
	}

	globalThis.IntersectionObserver = IntersectionObserver;
	window.IntersectionObserver = IntersectionObserver;
}

if (!window.visualViewport) {
	Object.defineProperty(window, 'visualViewport', {
		configurable: true,
		value: {
			width: window.innerWidth || 1024,
			height: window.innerHeight || 768,
			offsetLeft: 0,
			offsetTop: 0,
			pageLeft: 0,
			pageTop: 0,
			scale: 1,
			addEventListener() {},
			removeEventListener() {},
		},
	});
}

if (typeof window.matchMedia !== 'function') {
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		value: query => ({
			matches: false,
			media: query,
			onchange: null,
			addListener() {},
			removeListener() {},
			addEventListener() {},
			removeEventListener() {},
			dispatchEvent() {
				return false;
			},
		}),
	});
}
