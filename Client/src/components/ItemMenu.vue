<template>
	<v-menu location="bottom end">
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
// The labeled actions of a list row or card, where there is no room or no mouse for icon buttons.
// Each entry takes the props of a v-list-item: { title, prependIcon, color, onClick, to, href, ... }
defineProps({
	actions: { type: Array, required: true },
});

// A class on this component is meant for the button
defineOptions({ inheritAttrs: false });

</script>
