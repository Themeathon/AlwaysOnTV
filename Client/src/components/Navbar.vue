<template>
	<v-app-bar
		prominent
		fixed
		:height="isHidden"
	>
		<v-app-bar-nav-icon
			variant="text"
			@click.stop="drawer = !drawer"
		/>
		<v-toolbar-title>{{ route.meta.title }}</v-toolbar-title>
	</v-app-bar>

	<v-navigation-drawer
		v-model="drawer"
		location="left"
	>
		<v-list class="pt-0">
			<template
				v-for="item in navItems"
				:key="item.title"
			>
				<v-divider
					v-if="item.divider"
					thickness="2"
				/>

				<v-list-item
					:to="{ name: item.name }"
					color="primary"
				>
					<template #prepend>
						<v-icon :icon="item.icon" />
					</template>

					{{ item.title }}
				</v-list-item>
			</template>
			<!-- In the footer on larger windows -->
			<template v-if="!mdAndUp || height < 500">
				<v-divider thickness="2" />
				<v-list-item
					prepend-icon="mdi-github"
					title="Help &amp; Discussions"
					href="https://github.com/Themeathon/AlwaysOnTV/discussions"
					target="_blank"
					rel="noopener"
				/>
				<v-list-item
					prepend-icon="mdi-coffee"
					title="Support us on Ko-fi"
					href="https://ko-fi.com/alwaysontv"
					target="_blank"
				/>
			</template>
		</v-list>
	</v-navigation-drawer>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';

import emitter from '@/event-bus';

const { mdAndUp, height } = useDisplay();
const hideNavbar = ref(false);
const isHidden = computed(() => {
	return hideNavbar.value ? '0' : '60';
});

emitter.$on('navbar_update', hidden => {
	hideNavbar.value = hidden;
});

const drawer = ref(false);
const navItems = [
	{
		title: 'Dashboard',
		name: 'dashboard',
		icon: 'mdi-home',
	},
	{
		title: 'Video Player',
		name: 'video-player',
		icon: 'mdi-television',
		divider: true,
	},
	{
		title: 'Playlists',
		name: 'playlists',
		icon: 'mdi-playlist-edit',
		divider: true,
	},
	{
		title: 'Videos',
		name: 'videos',
		icon: 'mdi-video',
	},
	{
		title: 'Games',
		name: 'games',
		icon: 'mdi-controller',
	},
	{
		title: 'Settings',
		name: 'settings',
		icon: 'mdi-cog',
		divider: true,
	},
];

const route = useRoute();
</script>
