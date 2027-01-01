<template>
	<div
		ref="root"
		class="setting-item"
		:class="{ 'setting-item--match': isMatch, 'setting-item--dimmed': search.isDimmed(section, isMatch) }"
	>
		<slot />
	</div>
</template>

<script setup>
import { inject, onBeforeUnmount, onMounted, onUpdated, ref, useId, watch } from 'vue';

const props = defineProps({
	section: { type: String, required: true },
	// Finds the setting by words that are not on the page, such as options that only show once it is turned on
	keywords: { type: String, default: '' },
});

const search = inject('settingsSearch');
const id = useId();
const root = ref(null);
const isMatch = ref(false);

const update = () => {
	isMatch.value = search.matches(`${root.value.textContent} ${props.keywords}`);
	search.report(id, isMatch.value ? props.section : null);
};

watch(search.words, update, { flush: 'post' });
onMounted(update);
onUpdated(update);
onBeforeUnmount(() => search.report(id, null));
</script>

<style scoped>
.setting-item {
	border-radius: 4px;
	/* Room for the search bar, the save bar and the navigation, which stay in view */
	scroll-margin: calc(var(--v-layout-top, 64px) + 130px) 0 calc(var(--v-layout-bottom, 0px) + 76px);
	transition: opacity 0.15s;
}

.setting-item--match {
	background: rgba(var(--v-theme-primary), 0.12);
	outline: 2px solid rgb(var(--v-theme-primary));
	outline-offset: 2px;
}

.setting-item--dimmed {
	opacity: 0.35;
}

/* Still usable, so it becomes readable as soon as someone uses it */
.setting-item--dimmed:hover,
.setting-item--dimmed:focus-within {
	opacity: 1;
}
</style>
