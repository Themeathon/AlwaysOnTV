<template>
	<div>
		<v-slider
			:model-value="dragged ?? progress"
			:min="0"
			:max="length || 1"
			:step="1"
			:disabled="disabled || isWaiting"
			:thumb-size="14"
			:track-size="4"
			hide-details
			density="compact"
			name="Position"
			class="ma-0"
			@start="value => { dragged = value; }"
			@update:model-value="value => { dragged = value; }"
			@end="jump"
			@keyup="jump"
		/>
		<div class="seek-times text-medium-emphasis">
			<span>{{ formatClock(dragged ?? progress) }}</span>
			<span>{{ formatClock(length) }}</span>
		</div>
	</div>
</template>

<script setup>
import { ref } from 'vue';

import { formatClock } from '@/duration';
import { disabled, isWaiting, length, progress, seek } from '@/player';

// The chosen position while the mouse holds the slider or a key is down. The video goes on playing behind it.
const dragged = ref(null);
const jump = () => {
	if (dragged.value === null) return;
	seek(dragged.value);
	dragged.value = null;
};
</script>
