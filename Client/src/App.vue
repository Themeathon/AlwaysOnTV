<template>
	<v-app id="application">
		<Authorization
			v-if="!isAuthenticated || state.isLinkInvalid"
			@authenticate="isAuthenticated = true"
		/>
		<template v-else>
			<Navbar />
			<v-main v-if="route.name === 'video-player'">
				<router-view />
			</v-main>
			<!-- Scrolls between the bars, so nothing ends up behind them -->
			<v-main
				v-else
				scrollable
			>
				<div class="page-frame">
					<ObsIncidentBanner />
					<PlaybackHealthBanner />
					<UpdateBanner />
					<router-view />
				</div>
			</v-main>
			<ActionSheet />
		</template>
	</v-app>
</template>

<script setup>
import { ref } from 'vue';
import { useRoute } from 'vue-router';

import ActionSheet from '@/components/ActionSheet.vue';
import Authorization from '@/components/Authorization.vue';
import Navbar from '@/components/Navbar.vue';
import ObsIncidentBanner from '@/components/ObsIncidentBanner.vue';
import PlaybackHealthBanner from '@/components/PlaybackHealthBanner.vue';
import UpdateBanner from '@/components/UpdateBanner.vue';
import emitter from '@/event-bus';
import { playerKey } from '@/password';
import { state } from '@/socket';

const route = useRoute();

const isAuthenticated = ref(false);
const backgroundColor = ref(playerKey ? 'transparent' : 'rgb(var(--v-theme-background))');

emitter.$on('navbar_update', isHidden => {
	backgroundColor.value = isHidden ? 'transparent' : 'rgb(var(--v-theme-background))';
});
</script>

<style>
#application {
	background: v-bind(backgroundColor);
}
</style>
