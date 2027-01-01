<template>
	<div class="move-buttons">
		<v-btn
			icon="mdi-chevron-up"
			variant="text"
			:disabled="isFirst"
			aria-label="Move up"
			@click.stop="emit('up')"
		/>
		<v-btn
			icon="mdi-chevron-down"
			variant="text"
			:disabled="isLast"
			aria-label="Move down"
			@click.stop="emit('down')"
		/>
	</div>
</template>

<script setup>
// Stands in for dragging on touch screens
defineProps({ isFirst: Boolean, isLast: Boolean });
const emit = defineEmits(['up', 'down']);
</script>
