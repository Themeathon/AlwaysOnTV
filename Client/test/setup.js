if (typeof globalThis.ResizeObserver === 'undefined') {
	class ResizeObserver {
		observe() {}
		unobserve() {}
		disconnect() {}
	}

	globalThis.ResizeObserver = ResizeObserver;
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
}

if (!globalThis.visualViewport) {
	Object.defineProperty(globalThis, 'visualViewport', {
		configurable: true,
		value: {
			width: globalThis.innerWidth || 1024,
			height: globalThis.innerHeight || 768,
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

if (typeof globalThis.matchMedia !== 'function') {
	Object.defineProperty(globalThis, 'matchMedia', {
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
