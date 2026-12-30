const listeners = new Map();

export default {
	$on(event, handler) {
		if (!listeners.has(event)) listeners.set(event, new Set());
		listeners.get(event).add(handler);
	},
	$off(event, handler) {
		listeners.get(event)?.delete(handler);
	},
	$emit(event, ...args) {
		for (const handler of [...listeners.get(event) ?? []]) handler(...args);
	},
};
