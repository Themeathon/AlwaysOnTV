<template>
	<v-alert
		v-if="permanent || isOpen"
		color="primary"
		variant="tonal"
		density="compact"
	>
		<template #prepend>
			<v-icon
				icon="mdi-star-outline"
				color="kofi"
			/>
		</template>
		<div class="d-flex flex-wrap align-center ga-2">
			<span class="flex-grow-1">
				<strong>Do you like Always On TV?</strong>
				A star on GitHub helps others find it.<template v-if="!permanent">
					We only ask once.
				</template>
			</span>
			<v-btn
				color="primary"
				variant="flat"
				size="small"
				prepend-icon="mdi-github"
				:href="REPO_URL"
				target="_blank"
				rel="noopener"
				@click="close"
			>
				Star on GitHub
			</v-btn>
			<v-btn
				v-if="!permanent"
				variant="text"
				size="small"
				@click="close"
			>
				No thanks
			</v-btn>
		</div>
	</v-alert>
</template>

<script setup>
import { ref, watch } from 'vue';

import ky from '@/ky';
import { history } from '@/player';
import { REPO_URL } from '@/utils';

// The settings always show it, the dashboard asks once
const { permanent } = defineProps({ permanent: Boolean });

const isOpen = ref(false);

// Only after a few videos have played, so nobody is asked before it works
const VIDEOS_PLAYED = 5;
const stop = watch(() => history.value.length >= VIDEOS_PLAYED, async isReady => {
	if (!isReady) return;
	stop();
	// Without an answer, the next visit asks
	const settings = await ky.get('settings').json().catch(() => null);
	isOpen.value = settings?.star_prompt_seen === false;
});

// Saved on the server, so that no other browser asks again
const close = () => {
	isOpen.value = false;
	ky.post('settings', { json: { star_prompt_seen: true } }).catch(() => {});
};
</script>
