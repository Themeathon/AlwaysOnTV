<template>
	<v-btn
		v-if="isTouch"
		v-bind="$attrs"
		icon="mdi-dots-vertical"
		variant="text"
		aria-label="Actions"
		@click.stop="openSheet($props)"
	/>
	<v-menu
		v-else
		location="bottom end"
	>
		<template #activator="{ props: menuProps }">
			<v-btn
				v-bind="{ ...menuProps, ...$attrs }"
				icon="mdi-dots-vertical"
				size="small"
				variant="text"
				aria-label="Actions"
				@click.stop
			/>
		</template>

		<v-list density="comfortable">
			<v-list-item
				v-for="{ color, ...action } in actions.filter(Boolean)"
				:key="action.title"
				v-bind="action"
				:base-color="color"
			/>
		</v-list>
	</v-menu>
</template>

<script setup>
import { openSheet, useTouch } from '@/touch';

// The labeled actions of a list row or card: a menu, or a sheet with large entries on touch screens.
// Each entry takes the props of a v-list-item: { title, prependIcon, color, onClick, to, href, ... }
// title, info and image say in the sheet what the actions belong to.
defineProps({
	actions: { type: Array, required: true },
	title: { type: String, default: '' },
	info: { type: String, default: '' },
	image: { type: String, default: '' },
});

// A class on this component is meant for the button
defineOptions({ inheritAttrs: false });

const isTouch = useTouch();
</script>
