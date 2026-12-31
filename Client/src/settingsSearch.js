import { computed, provide, reactive, ref } from 'vue';

const toWords = text => text.toLowerCase().split(/\s+/).filter(Boolean);

// Shared by the settings page and its SettingItems. `titles` maps every section to the text of its tabs.
export function useSettingsSearch(titles) {
	const query = ref('');
	const words = computed(() => toWords(query.value ?? ''));
	// Id of every matching setting → its section
	const found = reactive(new Map());

	const matches = text => {
		const lower = text.toLowerCase();
		return words.value.length > 0 && words.value.every(word => lower.includes(word));
	};
	const matchedSections = computed(() => new Set([
		...found.values(),
		...Object.keys(titles).filter(section => matches(titles[section])),
	]));

	provide('settingsSearch', {
		words,
		matches,
		report: (id, section) => {
			if (section) found.set(id, section);
			else found.delete(id);
		},
		// Someone who searched for the section itself wants to see all of it
		isDimmed: (section, isMatch) => matchedSections.value.size > 0 && !isMatch && !matches(titles[section]),
	});

	return { query, words, matchCount: computed(() => found.size), matchedSections };
}
