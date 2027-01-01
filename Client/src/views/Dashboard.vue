<template>
	<div
		class="dash"
		:class="{ 'dash--12h': formats.clock === '12h' }"
	>
		<StarBanner />
		<NowPlaying />
		<section>
			<header class="dash-head">
				<v-btn-toggle
					v-if="isTabbed"
					v-model="tab"
					mandatory
					density="compact"
					variant="text"
					class="dash-switch"
				>
					<v-btn value="queue">
						Queue
					</v-btn>
					<v-btn value="history">
						History
					</v-btn>
				</v-btn-toggle>
				<h2 v-else>
					Queue
				</h2>
				<small class="text-medium-emphasis">{{ showsQueue ? join(countVideos(queue.items.length), queue.items.length && queueLength) : countVideos(history.length) }}</small>
				<QueueActions
					v-if="showsQueue"
					:menu="xs"
				/>
			</header>
			<Timeline v-if="showsQueue" />
			<HistoryRows v-else />
		</section>
		<section v-if="!isTabbed">
			<header class="dash-head">
				<h2>History</h2>
			</header>
			<HistoryRows />
		</section>
	</div>
	<QueueDialogs />
</template>

<script setup>
import { computed, ref } from 'vue';
import { useDisplay } from 'vuetify';

import HistoryRows from '@/components/player/HistoryRows.vue';
import NowPlaying from '@/components/player/NowPlaying.vue';
import QueueActions from '@/components/player/QueueActions.vue';
import QueueDialogs from '@/components/player/QueueDialogs.vue';
import Timeline from '@/components/player/Timeline.vue';
import StarBanner from '@/components/StarBanner.vue';
import { formats } from '@/formats';
import { history, join, queue, queueLength, usePlayer } from '@/player';
import { countVideos } from '@/utils';

usePlayer();

// Queue and history share the page on wide windows, otherwise each gets a tab
const { xs, mdAndDown: isTabbed } = useDisplay();
const tab = ref('queue');
const showsQueue = computed(() => !isTabbed.value || tab.value === 'queue');
</script>
