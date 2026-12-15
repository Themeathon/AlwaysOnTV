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
			</span>
			<v-btn
				v-if="problem.cookies"
				to="/settings?tab=playback"
				variant="outlined"
				size="small"
				prepend-icon="mdi-cookie"
			>
				{{ health.cookies === 'missing' ? 'Add cookies' : 'Update cookies' }}
			</v-btn>
			<v-btn
				v-if="problem.ytdlp"
				to="/settings?tab=playback"
				variant="outlined"
				size="small"
				prepend-icon="mdi-download"
			>
				Update yt-dlp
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
import ky from '@/ky';
import emitter from '@/event-bus';

const REFRESH_INTERVAL = 60 * 1000;

const health = ref(null);
let timer = null;

const problem = computed(() => {
	const playback = health.value?.playback;
	if (!playback) return null;

	if (playback.state === 'bot_check' && !playback.bot_check_with_cookies) return {
		color: 'error', icon: 'mdi-robot-angry', cookies: true, ytdlp: false, help: true,
		text: 'YouTube blocked playback with its "confirm you\'re not a bot" check. Adding your YouTube cookies usually fixes this.',
	};
	if (playback.state === 'bot_check') return {
		color: 'error', icon: 'mdi-robot-angry', cookies: true, ytdlp: false, help: true,
		text: 'YouTube blocked playback with its bot check even with your cookies. Export fresh cookies.',
	};
	if (playback.state === 'failing') return {
		color: 'warning', icon: 'mdi-alert', cookies: false, ytdlp: health.value.ytdlp_source !== 'system', help: true,
		text: `YouTube playback failed ${playback.failures} times in a row. An outdated yt-dlp is the usual cause${health.value.ytdlp_source === 'system' ? ', so update it with your package manager (for example sudo pacman -Syu yt-dlp, sudo apt upgrade yt-dlp or pip install -U yt-dlp)' : ''}.`,
	};
	if (health.value.cookies === 'expired') return {
		color: 'warning', icon: 'mdi-cookie-alert', cookies: true, ytdlp: false, help: false,
		text: 'Your YouTube cookies have expired. Export fresh ones before YouTube starts blocking playback.',
	};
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
