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
			<Footer v-if="route.name !== 'video-player' && showsFooter" />
		</template>
	</v-app>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';

import Authorization from '@/components/Authorization.vue';
import Footer from '@/components/Footer.vue';
import Navbar from '@/components/Navbar.vue';
import ObsIncidentBanner from '@/components/ObsIncidentBanner.vue';
import PlaybackHealthBanner from '@/components/PlaybackHealthBanner.vue';
import UpdateBanner from '@/components/UpdateBanner.vue';
import emitter from '@/event-bus';

const route = useRoute();
const { mdAndUp, height } = useDisplay();
// Phones need the room, also when held sideways
const showsFooter = computed(() => mdAndUp.value && height.value >= 500);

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

.card-menu {
	position: absolute;
	top: 4px;
	right: 4px;
	border-radius: 50%;
	background: rgba(0, 0, 0, 0.65);
}

.v-dialog .v-card-title {
	overflow-wrap: anywhere;
	white-space: normal;
}

.phone-only {
	display: none !important;
}

/* A phone held sideways: once the banner is scrolled away, the page fits the screen */
@media (max-height: 500px) {
	.page {
		min-height: 320px;
	}
}

@media (max-width: 599.98px) {
	.page {
		min-height: 400px;
	}

	.phone-only {
		display: inline-flex !important;
	}

	.hide-on-phone {
		display: none !important;
	}

	.page-frame > .v-alert {
		font-size: 0.8125rem;
		line-height: 1.25rem;
	}

	.page-frame > .v-alert .v-alert__prepend {
		display: none;
	}

	.page-toolbar {
		gap: 8px;
		padding: 8px;
	}

	.page-toolbar > .v-btn:not(.v-btn--icon) {
		flex: 1 1 auto;
		padding-inline: 10px;
	}

	/* Too wide to share a row with the buttons, but not with the switches */
	.page-toolbar > .v-text-field {
		flex: 1 1 55%;
		max-width: none !important;
	}

	.page-toolbar > .v-pagination {
		flex: 1 1 100%;
	}

	.page-area {
		margin: 8px !important;
	}

	.v-virtual-scroll .v-list-item {
		padding-inline: 8px !important;
	}

	.v-virtual-scroll .v-list-item__prepend > .v-img {
		flex: none;
		width: 96px !important;
		height: auto !important;
		margin-inline: 0 12px !important;
	}

	.v-virtual-scroll .v-list-item__prepend > .poster {
		width: 60px !important;
	}

	.v-virtual-scroll .v-list-item__prepend > .v-list-item__spacer {
		display: none;
	}

	.v-virtual-scroll .v-list-item-title {
		display: -webkit-box;
		overflow: hidden;
		overflow-wrap: anywhere;
		font-size: 0.9375rem !important;
		font-weight: 500 !important;
		line-height: 1.25rem;
		white-space: normal;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
	}

	.v-virtual-scroll .v-list-item-subtitle {
		font-size: 0.8125rem !important;
	}

	.v-virtual-scroll .v-list-item__append {
		margin-inline-start: 4px;
	}

	.playlist-header {
		flex-wrap: wrap;
		gap: 12px;
	}

	.playlist-header > .v-spacer {
		display: none;
	}

	.playlist-header > .v-img {
		flex: 0 0 112px;
		margin: 0 !important;
	}

	.playlist-header > .playlist-title {
		flex: 1 1 0;
		min-width: 0;
	}

	.playlist-header > .playlist-buttons {
		flex: 1 1 100%;
		flex-flow: row wrap !important;
		gap: 8px;
		margin: 0 !important;
	}

	.playlist-header > .v-btn {
		flex: 1 1 100%;
		margin: 0 !important;
	}

	.playlist-header .v-btn--block {
		flex: 1 1 auto;
		min-width: 0;
		margin: 0 !important;
		padding-inline: 10px;
	}

	.v-dialog:not(.v-dialog--fullscreen) > .v-overlay__content {
		width: calc(100% - 24px) !important;
		max-width: none !important;
		max-height: calc(100% - 24px);
		margin: 12px;
	}

	.v-dialog:not(.v-dialog--fullscreen) .v-card-text .v-img {
		max-width: 220px;
		margin-inline: auto;
	}
}
</style>
