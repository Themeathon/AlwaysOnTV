<template>
	<div class="controls">
		<v-btn
			v-for="{ icon, label, main, run } in buttons"
			:key="label"
			:prepend-icon="icon"
			:color="main ? 'primary' : undefined"
			:variant="main ? 'flat' : 'tonal'"
			:disabled="disabled"
			:loading="isWaiting"
			@click="run"
		>
			{{ label }}
		</v-btn>
		<!-- On the row, since disabled buttons do not notice the mouse -->
		<v-tooltip
			activator="parent"
			location="top"
			:disabled="!disabled"
			:text="disabledReason"
		/>
	</div>
</template>

<script setup>
import { computed } from 'vue';

import { disabled, disabledReason, isPlaying, isWaiting, refresh, skip, togglePlaying } from '@/player';

const buttons = computed(() => [
	{ icon: isPlaying.value ? 'mdi-pause' : 'mdi-play', label: isPlaying.value ? 'Pause' : 'Play', main: true, run: togglePlaying },
	{ icon: 'mdi-skip-next', label: 'Skip', run: skip },
	{ icon: 'mdi-refresh', label: 'Refresh', run: refresh },
]);
</script>
