<template>
	<template v-if="!isHidden">
		<v-navigation-drawer
			v-if="!smAndDown"
			permanent
			:rail="isCollapsed"
			rail-width="68"
			width="224"
			class="sidebar"
			:class="{ 'sidebar--collapsed': isCollapsed }"
		>
			<div class="sidebar-head">
				<span
					v-if="!isCollapsed"
					class="brand"
				>Always On TV</span>
				<v-btn
					:icon="isCollapsed ? 'mdi-menu' : 'mdi-menu-open'"
					size="small"
					variant="text"
					:aria-label="isCollapsed ? 'Show sidebar' : 'Hide sidebar'"
					:aria-expanded="!isCollapsed"
					@click="isCollapsed = !isCollapsed"
				/>
			</div>
			<v-list nav>
				<v-list-item
					v-for="item in items"
					:key="item.name"
					:to="{ name: item.name }"
					:active="isActive(item)"
					:prepend-icon="item.icon"
					:title="item.title"
				>
					<v-tooltip
						v-if="isCollapsed"
						activator="parent"
						location="end"
						:text="item.title"
					/>
				</v-list-item>
			</v-list>
			<template #append>
				<v-list nav>
					<v-list-item
						v-for="link in links"
						:key="link.title"
						v-bind="link"
						class="sidebar-link"
					>
						<v-tooltip
							v-if="isCollapsed"
							activator="parent"
							location="end"
							:text="link.title"
						/>
					</v-list-item>
				</v-list>
			</template>
		</v-navigation-drawer>

		<template v-else>
			<v-app-bar
				height="52"
				class="topbar"
			>
				<span class="brand">Always On TV</span>
				<v-spacer />
				<v-menu location="bottom end">
					<template #activator="{ props: menuProps }">
						<v-btn
							v-bind="menuProps"
							icon="mdi-dots-vertical"
							variant="text"
							aria-label="More"
						/>
					</template>
					<v-list>
						<v-list-item
							v-for="link in [player, ...links]"
							:key="link.title"
							v-bind="link"
						/>
					</v-list>
				</v-menu>
			</v-app-bar>
			<v-bottom-navigation
				tag="nav"
				grow
				height="60"
				class="bottombar"
			>
				<v-btn
					v-for="item in items.filter(({ name }) => name !== 'video-player')"
					:key="item.name"
					:to="{ name: item.name }"
					:active="isActive(item)"
					:class="{ active: isActive(item) }"
				>
					<v-icon :icon="item.icon" />
					<span>{{ item.title }}</span>
				</v-btn>
			</v-bottom-navigation>
		</template>
	</template>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useDisplay } from 'vuetify';

import emitter from '@/event-bus';
import { playerKey } from '@/password';
import { GUIDE_URL } from '@/utils';

const { smAndDown } = useDisplay();
const route = useRoute();
// From the start with a player link, or viewers would see it after every reload
const isHidden = ref(Boolean(playerKey));
emitter.$on('navbar_update', hidden => { isHidden.value = hidden; });

const isCollapsed = ref(localStorage.getItem('sidebar_collapsed') === 'true');
watch(isCollapsed, value => { localStorage.setItem('sidebar_collapsed', value); });

const items = [
	{ title: 'Dashboard', name: 'dashboard', icon: 'mdi-view-dashboard-outline' },
	{ title: 'Playlists', name: 'playlists', icon: 'mdi-playlist-play' },
	{ title: 'Videos', name: 'videos', icon: 'mdi-movie-open-outline' },
	{ title: 'Games', name: 'games', icon: 'mdi-controller-classic-outline' },
	{ title: 'Player', name: 'video-player', icon: 'mdi-television-play' },
	{ title: 'Settings', name: 'settings', icon: 'mdi-cog-outline' },
];
const player = { title: 'Video Player', prependIcon: 'mdi-television-play', to: { name: 'video-player' } };
const links = [
	{ title: 'Guide', class: 'link-guide', prependIcon: 'mdi-book-open-variant-outline', href: GUIDE_URL, target: '_blank', rel: 'noopener' },
	{ title: 'Help & Discussions', class: 'link-help', prependIcon: 'mdi-help-circle-outline', href: 'https://github.com/Themeathon/AlwaysOnTV/discussions', target: '_blank', rel: 'noopener' },
	{ title: 'Support us on Ko-fi', class: 'link-kofi', prependIcon: 'mdi-coffee-outline', href: 'https://ko-fi.com/alwaysontv', target: '_blank', rel: 'noopener' },
];
const isActive = ({ name }) => route.name === name || (name === 'playlists' && route.path.startsWith('/playlists'));
</script>
