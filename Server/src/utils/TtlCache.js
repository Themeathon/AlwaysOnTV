// Values are shared, not copied, so callers must not change what they get
export default class TtlCache {
	entries = new Map();

	constructor(ttl) {
		this.ttl = ttl;
	}

	get(key) {
		const entry = this.entries.get(key);
		return entry && entry.expiresAt > Date.now() ? entry.value : undefined;
	}

	has(key) {
		return this.get(key) !== undefined;
	}

	set(key, value) {
		const now = Date.now();
		// Re-inserted at the end, so the oldest entries always come first
		this.entries.delete(key);
		for (const [oldKey, { expiresAt }] of this.entries) {
			if (expiresAt > now) break;
			this.entries.delete(oldKey);
		}
		this.entries.set(key, { value, expiresAt: now + this.ttl });
	}
}
