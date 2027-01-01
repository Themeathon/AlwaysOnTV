<template>
	<v-alert
		v-if="state.obs?.incident"
		color="error"
		variant="tonal"
		icon="mdi-television-off"
		density="compact"
		class="ma-2"
	>
		<div class="d-flex flex-wrap align-center ga-2">
			<span class="flex-grow-1">
				Videos stopped playing, so OBS left the scene "{{ state.obs.incident.scene }}" on {{ formatDate(state.obs.incident.since) }} at {{ formatTime(state.obs.incident.since) }}.
				{{ state.obs.auto_resolve_enabled
					? 'OBS switches back by itself once videos play again, or when you click Resolved.'
					: 'Fix the problem, then click Resolved to switch back.' }}
				<span
					v-if="!canSwitch"
					class="d-block text-caption"
				>The player in OBS is not connected or has no permission to change scenes, so you also have to switch the scene in OBS yourself.</span>
			</span>
			<v-btn
				variant="tonal"
				size="small"
				prepend-icon="mdi-check"
				@click="socket.emit('obs_resolve')"
			>
				Resolved
			</v-btn>
		</div>
	</v-alert>
</template>

<script setup>
import { computed } from 'vue';

import { formatDate, formatTime } from '@/formats';
import { socket, state } from '@/socket';

const canSwitch = computed(() => state.obs.player?.level >= 4);
</script>
