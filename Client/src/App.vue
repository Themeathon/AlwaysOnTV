<template>
	<v-app id="application">
		<Authorization
			v-if="!isAuthenticated"
			@authenticate="isAuthenticated = true"
		/>
		<template v-else>
			<Navbar />
			<v-main v-if="route.name === 'video-player'">
				<router-view />
			</v-main>
			<!-- Scrolls between the bars, so nothing ends up behind the footer -->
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
			<Footer v-if="route.name !== 'video-player'" />
		</template>
	</v-app>
</template>

<script setup>
import { ref } from 'vue';
import { useRoute } from 'vue-router';

import Authorization from '@/components/Authorization.vue';
import Footer from '@/components/Footer.vue';
import Navbar from '@/components/Navbar.vue';
import ObsIncidentBanner from '@/components/ObsIncidentBanner.vue';
import PlaybackHealthBanner from '@/components/PlaybackHealthBanner.vue';
import UpdateBanner from '@/components/UpdateBanner.vue';
import emitter from '@/event-bus';

const route = useRoute();

const isAuthenticated = ref(false);
const backgroundColor = ref('rgb(var(--v-theme-background))');

emitter.$on('navbar_update', isHidden => {
	backgroundColor.value = isHidden ? 'transparent' : 'rgb(var(--v-theme-background))';
});
</script>

<style>
#application {
	background: v-bind(backgroundColor);
}

.page-frame {
	display: flex;
	flex-direction: column;
	height: 100%;
}

/* Alerts grow by default */
.page-frame > .v-alert {
	flex: none;
}

/* Fills the room the banners leave. On very low windows the page scrolls instead of squeezing its content. */
.page {
	display: flex;
	flex: 1 0 0;
	flex-direction: column;
	min-height: 480px;
}

/* The only part of a page that scrolls */
.page-area {
	flex: 1 1 0;
	min-height: 0;
	overflow-y: auto;
}

.page-toolbar {
	display: flex;
	flex-wrap: wrap;
	gap: 12px;
	align-items: center;
	justify-content: center;
	padding: 12px 16px;
	border-bottom: 3px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.card-grid {
	display: grid;
	justify-content: center;
}

.card-info {
	display: flex;
	flex-direction: column;
	gap: 4px;
	justify-content: center;
	padding: 6px 8px;
	font-size: 0.8125rem;
	line-height: 1.25rem;
	text-align: center;
}

.card-title {
	font-size: 0.9375rem;
	font-weight: 500;
}

.clamp-1,
.clamp-2 {
	display: -webkit-box;
	overflow: hidden;
	overflow-wrap: anywhere;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 1;
}

.clamp-2 {
	-webkit-line-clamp: 2;
}
</style>
