<template>
	<div>
		<video
			id="videoPlayer"
			ref="videoRef"
			:controls="showControls"
			playsinline
		/>
		<div
			v-if="playbackProblem"
			class="playback-problem"
		>
			{{ playbackProblem }}
		</div>
		<v-snackbar
			:model-value="showObsHint"
			timeout="-1"
			location="bottom"
			multi-line
		>
			Want to show this player on your stream? It can be added to OBS as a browser source.
			<template #actions>
				<v-btn
					variant="text"
					@click="dismissObsHint(false)"
				>
					No thanks
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					@click="dismissObsHint(true)"
				>
					Show me how
				</v-btn>
			</template>
		</v-snackbar>
	</div>
</template>

<script setup>
import { MediaPlayer } from 'dashjs';
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import emitter from '@/event-bus';
import ky, { API_URL, queue } from '@/ky';
import { asyncEmit, socket } from '@/socket';

// One <video> plays everything: local files and downloads natively, YouTube DASH streams through dash.js
const videoRef = ref(null);
let dash = null;

const currentVideo = ref({});
// Tells the server which play we are leaving, so several open players advance the queue only once.
// Kept apart from currentVideo, which is emptied while loading and replaced by fallback videos.
let playId;
// Where to start the next load: the server's position after a page reload, or ours after a refresh
let resumeTime = 0;
let isLoading = true;
let lengthUpdateSent = false;

const hideControls = ref(false);
const showControls = ref(true);

// One-time pointer for new users to the OBS guide
const OBS_HINT_KEY = 'obs_hint_seen';
const router = useRouter();
const showObsHint = ref(false);

const dismissObsHint = openGuide => {
	localStorage.setItem(OBS_HINT_KEY, 'true');
	showObsHint.value = false;
	if (openGuide) router.push('/settings?tab=obs');
};

// Following the leading player: small gaps close by playing slightly faster or slower, larger ones by a seek
const SYNC_TOLERANCE = 0.1;
const SYNC_SEEK_THRESHOLD = 1;
const SYNC_RATE_CHANGE = 0.1;
let lastSync = 0;
let ignoreSyncUntil = 0;

let freezeCheckInterval = null;
let freezeCounter = 0;
let retryAttempts = 0;

// Every video fails the same way during a bot check, so skipping would only empty the queue
const PROBLEM_RETRY_DELAY = 30 * 1000;
const MAX_PROBLEM_RETRIES = 3;
const playbackProblem = ref('');
let problemRetries = 0;
// True while a local video stands in for a YouTube video that cannot play
let isFallback = false;

const clearPlaybackProblem = () => {
	playbackProblem.value = '';
	problemRetries = 0;
};

const handleKeyPress = event => {
	if (event.key === 'k') {
		hideControls.value = !hideControls.value;
		showControls.value = !hideControls.value;
		emitter.$emit('navbar_update', hideControls.value);
		localStorage.setItem('navbar_hidden', JSON.stringify(hideControls.value));
	}
	if (event.key === 'c') {
		showControls.value = !showControls.value;
	}
};

const onTimeUpdate = () => {
	const video = videoRef.value;
	const duration = Number.isFinite(video.duration) ? video.duration : 0;

	// No leader to follow any more, or we became the leader
	if (video.playbackRate !== 1 && lastSync && Date.now() - lastSync > 1000) {
		video.playbackRate = 1;
		lastSync = 0;
	}

	if (!lengthUpdateSent && currentVideo.value?.id && !currentVideo.value.length && duration > 1) {
		socket.emit('update_video_length', { id: currentVideo.value.id, length: Math.round(duration) });
		lengthUpdateSent = true;
	}

	// The server keeps this time as the resume point of the YouTube video waiting in the queue
	if (!isFallback) {
		socket.emit('playback_update', {
			time: video.currentTime,
			length: duration || currentVideo.value?.length || 0,
			isPlaying: !video.paused,
			playId,
			isObs: Boolean(window.obsstudio),
		});
	}
	freezeCounter = 0;
};

const onEnded = () => {
	if (isFallback) onFallbackEnded();
	else fetchVideo(true);
};

const onPlaying = () => {
	isLoading = false;
	clearPlaybackProblem();
	socket.emit('update_playing_state', true);
	freezeCounter = 0;
};

// Browsers also pause at the end and while the next video loads, which must not pause the other players
const onPause = () => {
	if (!isLoading && !videoRef.value.ended) socket.emit('update_playing_state', false);
};

// Browsers block autoplay with sound until the page was clicked once; OBS does not.
// Muted playback beats a frozen first frame there, and the controls can unmute.
const startPlayback = async () => {
	const video = videoRef.value;
	try {
		await video.play();
	} catch (error) {
		if (error.name !== 'NotAllowedError') return;
		video.muted = true;
		await video.play().catch(() => socket.emit('update_playing_state', false));
	}
};

onMounted(async () => {
	const storedHidden = localStorage.getItem('navbar_hidden');
	hideControls.value = storedHidden ? JSON.parse(storedHidden) : false;
	showControls.value = !hideControls.value;
	emitter.$emit('navbar_update', hideControls.value);

	// window.obsstudio exists only inside OBS, and k mode means the player is already set up there
	showObsHint.value = !window.obsstudio && !hideControls.value && !localStorage.getItem(OBS_HINT_KEY);

	const video = videoRef.value;
	video.addEventListener('timeupdate', onTimeUpdate);
	video.addEventListener('ended', onEnded);
	video.addEventListener('playing', onPlaying);
	video.addEventListener('pause', onPause);

	socket.emit('player_register');

	try {
		const { progress } = await asyncEmit('request_video_time');
		resumeTime = progress || 0;
	} catch {
		resumeTime = 0;
	}

	window.addEventListener('keypress', handleKeyPress);

	await fetchVideo();
	startFreezeCheck();
});

// Before unmount, while the <video> still exists: its last events must not reach the handlers
onBeforeUnmount(() => {
	const video = videoRef.value;
	video?.removeEventListener('timeupdate', onTimeUpdate);
	video?.removeEventListener('ended', onEnded);
	video?.removeEventListener('playing', onPlaying);
	video?.removeEventListener('pause', onPause);

	socket.emit('player_unregister');

	for (const [event, handler] of Object.entries(socketHandlers)) socket.off(event, handler);

	clearSource();
	if (freezeCheckInterval) clearInterval(freezeCheckInterval);
	window.removeEventListener('keypress', handleKeyPress);
});

const clearSource = () => {
	if (dash) {
		dash.reset();
		dash = null;
	}

	const video = videoRef.value;
	if (video) {
		video.pause();
		video.removeAttribute('src');
		video.load();
	}

	isLoading = true;
	lengthUpdateSent = false;
};

const fetchVideo = async (nextVideo = false) => {
	clearSource();
	currentVideo.value = {};
	isFallback = false;
	freezeCounter = 0;
	retryAttempts = 0;

	try {
		const response = await queue(
			nextVideo ? 'next' : 'current',
			nextVideo ? { method: 'POST', json: { playId } } : { method: 'GET' },
		);

		if (response.status !== 200) {
			setTimeout(() => fetchVideo(nextVideo), 5000);
			return;
		}

		currentVideo.value = await response.json();
		playId = currentVideo.value.play_id;
		playVideo();
	} catch {
		setTimeout(() => fetchVideo(nextVideo), 5000);
	}
};

const playFile = url => {
	const video = videoRef.value;
	// A media fragment makes the browser start at the resume point without a separate seek
	video.src = resumeTime > 0 ? `${url}#t=${resumeTime}` : url;
	resumeTime = 0;
	startPlayback();
};

const playDash = mpdUrl => new Promise((resolve, reject) => {
	dash = MediaPlayer().create();

	dash.on(MediaPlayer.events.STREAM_INITIALIZED, () => {
		resumeTime = 0;
		resolve();
	});
	dash.on(MediaPlayer.events.PLAYBACK_NOT_ALLOWED, () => startPlayback());
	// Only errors before the stream starts reject; later ones are left to the freeze check
	dash.on(MediaPlayer.events.ERROR, reject);

	dash.initialize(videoRef.value, mpdUrl, true, resumeTime > 0 ? resumeTime : undefined);
});

const playVideo = async () => {
	if (!videoRef.value) return;

	try {
		if (currentVideo.value.source_type === 'local' && currentVideo.value.stream_url) {
			const viteApiUrl = import.meta.env.VITE_API_URL;
			const origin = viteApiUrl?.startsWith('http') ? new URL(viteApiUrl).origin : '';
			playFile(`${origin}${currentVideo.value.stream_url}`);
		} else if (currentVideo.value.source_type === 'youtube' && currentVideo.value.id) {
			const videoQuality = currentVideo.value.video_quality || 1080;
			const source = await ky.get('youtube/get-source', {
				searchParams: { videoId: currentVideo.value.id, videoQuality },
			}).json();

			if (source.type === 'file') playFile(`${API_URL}api/${source.path}`);
			else await playDash(`${API_URL}api/${source.path}`);
		}
	} catch (error) {
		console.error('Error during playVideo execution:', error);
		isLoading = false;

		const health = await ky.get('youtube/health').json().catch(() => null);
		const state = health?.playback?.state;

		if ((state === 'bot_check' || state === 'failing') && health.local_media_fallback) {
			playFallback();
			return;
		}

		// "failing" can also mean a few broken videos in a row, so those still get skipped after a few tries
		if (state === 'bot_check' || (state === 'failing' && problemRetries < MAX_PROBLEM_RETRIES)) {
			problemRetries++;
			playbackProblem.value = state === 'bot_check'
				? 'YouTube is blocking playback with its bot check. Retrying in 30 seconds.'
				: 'YouTube playback is failing. Retrying in 30 seconds.';
			setTimeout(() => fetchVideo(false), PROBLEM_RETRY_DELAY);
			return;
		}

		problemRetries = 0;
		setTimeout(() => fetchVideo(true), 5000);
	}
};

// Stays on local videos until the problem is fixed (new cookies, an update) or someone skips;
// the YouTube video stays first in the queue.
const playFallback = async () => {
	try {
		const response = await queue('fallback');
		clearSource();
		isFallback = true;
		currentVideo.value = await response.json();
		await playVideo();
	} catch {
		playbackProblem.value = 'YouTube playback is broken and no local video could be played. Retrying in 30 seconds.';
		setTimeout(() => fetchVideo(false), PROBLEM_RETRY_DELAY);
	}
};

const onFallbackEnded = async () => {
	const health = await ky.get('youtube/health').json().catch(() => null);

	if (health?.playback?.state === 'ok') fetchVideo(false);
	else playFallback();
};

const seek = value => {
	// Updates sent before the seek still carry the old position
	ignoreSyncUntil = Date.now() + 1000;
	// Setting currentTime directly stalls dash.js: it keeps loading audio from the old position
	if (dash) dash.seek(value);
	else if (videoRef.value) videoRef.value.currentTime = value;
};

// Named, so they can be removed again; otherwise every visit to the player adds another set
const socketHandlers = {
	connect: () => {
		socket.emit('player_register');
	},
	set_video_time: seek,
	// Sent by the leading player only, and never to itself
	update_dashboard: ({ time, playId: leaderPlayId }) => {
		const video = videoRef.value;
		if (!video || !leaderPlayId || isLoading) return;

		if (leaderPlayId !== playId) {
			resumeTime = time;
			fetchVideo();
			return;
		}

		if (isFallback || video.seeking || video.ended || Date.now() < ignoreSyncUntil) return;

		lastSync = Date.now();
		const drift = time - video.currentTime;

		if (Math.abs(drift) > SYNC_SEEK_THRESHOLD) {
			video.playbackRate = 1;
			seek(time);
		} else {
			video.playbackRate = Math.abs(drift) > SYNC_TOLERANCE ? 1 + Math.sign(drift) * SYNC_RATE_CHANGE : 1;
		}
	},
	skip_video: () => {
		fetchVideo(true);
	},
	update_playing_state: requestedIsPlaying => {
		const video = videoRef.value;
		if (!video || isLoading) return;

		if (requestedIsPlaying && video.paused) startPlayback();
		else if (!requestedIsPlaying && !video.paused) video.pause();
	},
	refresh_video: () => {
		if (videoRef.value && !isLoading) resumeTime = videoRef.value.currentTime;
		fetchVideo();
	},
};

for (const [event, handler] of Object.entries(socketHandlers)) socket.on(event, handler);

const startFreezeCheck = () => {
	if (freezeCheckInterval) clearInterval(freezeCheckInterval);
	freezeCounter = 0;
	retryAttempts = 0;

	freezeCheckInterval = setInterval(async () => {
		const video = videoRef.value;
		if (!video || video.paused || video.ended || isLoading) {
			freezeCounter = 0;
			return;
		}

		freezeCounter++;
		if (freezeCounter > 20) {
			if (retryAttempts >= 3) {
				await fetchVideo(true);
			} else {
				retryAttempts++;
				resumeTime = video.currentTime;
				await fetchVideo();
			}
			freezeCounter = 0;
		}
	}, 3000);
};
</script>

<style>
html, body {
  overflow-y: auto;
}
</style>

<style scoped>
.playback-problem {
	position: fixed;
	left: 50%;
	bottom: 10%;
	transform: translateX(-50%);
	padding: 8px 16px;
	border-radius: 4px;
	background: rgba(0, 0, 0, 0.7);
	color: white;
	font-size: 1.25rem;
	text-align: center;
	z-index: 10;
}

#videoPlayer {
  display: block;
  width: 100vw;
  height: 100vh;
  object-fit: contain;
  background-color: #000;
}
</style>
