<template>
	<v-alert
		v-if="problem"
		:color="problem.color"
		variant="tonal"
		:icon="problem.icon"
		density="compact"
		class="ma-2"
	>
		<div class="d-flex flex-wrap align-center ga-2">
			<span class="flex-grow-1">
				{{ problem.text }}
				<span
					v-if="problem.update && health.ytdlp_source === 'system'"
					class="d-block text-caption"
				>
					yt-dlp is installed by your system, so also update it with your package manager
					(for example <code>sudo pacman -Syu yt-dlp</code>, <code>sudo apt upgrade yt-dlp</code> or <code>pip install -U yt-dlp</code>).
				</span>
				<span
					v-if="isUpdating && status?.step"
					class="d-block text-caption"
				>{{ status.step }}...</span>
				<span
					v-for="note in status?.notes ?? []"
					:key="note"
					class="d-block text-caption"
				>{{ note }}</span>
				<span
					v-if="error"
					class="d-block text-caption text-error"
				>Update failed, nothing was changed: {{ error }}</span>
			</span>
			<v-btn
				v-if="problem.cookies"
				to="/settings?tab=youtube-access"
				variant="outlined"
				size="small"
				prepend-icon="mdi-cookie"
			>
				{{ health.cookies === 'missing' ? 'Add cookies' : 'Update cookies' }}
			</v-btn>
			<v-btn
				v-if="problem.update"
				:loading="isUpdating"
				variant="outlined"
				size="small"
				prepend-icon="mdi-update"
				@click="startSelfUpdate"
			>
				Update AlwaysOnTV
			</v-btn>
			<v-btn
				v-if="problem.help"
				href="https://github.com/Themeathon/AlwaysOnTV/discussions"
				target="_blank"
				rel="noopener"
				variant="text"
				size="small"
				prepend-icon="mdi-github"
			>
				Still broken? Ask on GitHub
			</v-btn>
		</div>
	</v-alert>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';

import emitter from '@/event-bus';
import ky from '@/ky';
import { useSelfUpdate } from '@/selfUpdate';

const REFRESH_INTERVAL = 60 * 1000;

const health = ref(null);
const { status, isUpdating, error, startSelfUpdate } = useSelfUpdate();
let timer = null;

const problem = computed(() => {
	const playback = health.value?.playback;
	if (!playback) return null;

	if (playback.state === 'bot_check' && !playback.bot_check_with_cookies) {
		return {
			color: 'error', icon: 'mdi-robot-angry', cookies: true, update: false, help: true,
			text: 'YouTube blocked playback with its "confirm you\'re not a bot" check. Adding your YouTube cookies usually fixes this.',
		};
	}
	if (playback.state === 'bot_check') {
		return {
			color: 'error', icon: 'mdi-robot-angry', cookies: true, update: true, help: true,
			text: 'YouTube blocked playback with its bot check even with your cookies. Export fresh cookies, or update AlwaysOnTV.',
		};
	}
	if (playback.state === 'failing') {
		return {
			color: 'warning', icon: 'mdi-alert', cookies: false, update: true, help: true,
			text: `YouTube playback failed ${playback.failures} times in a row. Outdated YouTube libraries are the usual cause, so updating AlwaysOnTV should fix this.`,
		};
	}
	if (health.value.cookies === 'expired') {
		return {
			color: 'warning', icon: 'mdi-cookie-alert', cookies: true, update: false, help: false,
			text: 'Your YouTube cookies have expired. Export fresh ones before YouTube starts blocking playback.',
		};
	}
	return null;
});

const fetchHealth = async () => {
	try {
		health.value = await ky.get('youtube/health').json();
	} catch {
		health.value = null;
	}
};

onMounted(() => {
	fetchHealth();
	timer = setInterval(fetchHealth, REFRESH_INTERVAL);
	emitter.$on('playback_health_changed', fetchHealth);
});

onUnmounted(() => {
	clearInterval(timer);
	emitter.$off('playback_health_changed', fetchHealth);
});
</script>
