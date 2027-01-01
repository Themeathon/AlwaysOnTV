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
			location="top"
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
import { controlObs } from '@/obs';
import { playerKey } from '@/password';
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

const RETRY_DELAY = 5 * 1000;
// Goes up with every load and on unmount: async work that started under an older number must do nothing
let loadId = 0;
let retryTimer = null;
let unmounted = false;
// True while a "next" request is unanswered. The server may have advanced already, so a load replacing it asks again.
let advancing = false;

const startLoad = () => {
	clearTimeout(retryTimer);
	retryTimer = null;
	return ++loadId;
};

const retryLater = (nextVideo, delay = RETRY_DELAY) => {
	clearTimeout(retryTimer);
	retryTimer = setTimeout(() => fetchVideo(nextVideo), delay);
};

const hideControls = ref(Boolean(playerKey));
const showControls = ref(!playerKey);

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

// Freeze checks without a video that really plays, across reloads and skips. A frozen video is given up
// after a good four minutes, so only a problem that skipping does not solve gets to five.
const MAX_STALLED_CHECKS = 100;
let stalledChecks = 0;
// Seconds that must play without a longer break before the problem counts as solved
const RECOVERY_NEEDED = 30;
let recoveredSeconds = 0;
let obsControl = null;

let freezeCheckInterval = null;
let freezeCounter = 0;
// Reloads of the current play since it last really played
let retryAttempts = 0;
// Seconds that must play before a reload counts as a success
const PROGRESS_NEEDED = 5;
let playedSeconds = 0;
let lastTime = NaN;
// Paused by the user or blocked by the browser before the video started
let stoppedWhileLoading = false;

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
		if (!playerKey) localStorage.setItem('navbar_hidden', JSON.stringify(hideControls.value));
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

	const update = {
		time: video.currentTime,
		length: duration || currentVideo.value?.length || 0,
		isPlaying: !video.paused,
		playId,
		isObs: Boolean(window.obsstudio),
	};
	// The server keeps the time of a playback_update as the resume point of the YouTube video waiting in the queue
	if (isFallback) socket.emit('fallback_update', { ...update, id: currentVideo.value.id });
	else socket.emit('playback_update', update);

	// Seeks also send this event, even when the video is frozen
	const step = video.currentTime - lastTime;
	lastTime = video.currentTime;
	if (step > 0) {
		freezeCounter = 0;
		playedSeconds += step;
		if (playedSeconds >= PROGRESS_NEEDED) stalledChecks = 0;
		recoveredSeconds += step;
		if (recoveredSeconds >= RECOVERY_NEEDED) {
			recoveredSeconds = 0;
			obsControl?.videosPlay();
		}
		if (!isFallback && playedSeconds >= PROGRESS_NEEDED) retryAttempts = 0;
	}
};

const onSeeking = () => {
	lastTime = NaN;
};

const onEnded = () => {
	if (isFallback) onFallbackEnded();
	else fetchVideo(true);
};

const onPlaying = () => {
	if (isLoading) freezeCounter = 0;
	isLoading = false;
	resumeTime = 0;
	clearPlaybackProblem();
	socket.emit('update_playing_state', true);
};

// Browsers also pause at the end and while the next video loads, which must not pause the other players
const onPause = () => {
	if (isLoading) stoppedWhileLoading = Boolean(currentVideo.value.id);
	else if (!videoRef.value.ended) socket.emit('update_playing_state', false);
};

// A missing or broken file. Health checks are about YouTube, so they say nothing about it.
const onError = () => {
	const video = videoRef.value;
	// dash.js handles the errors of its own source
	if (dash || !video.getAttribute('src')) return;

	console.error('Error of the video element:', video.error?.message);
	isLoading = false;

	if (isFallback) {
		clearTimeout(retryTimer);
		retryTimer = setTimeout(onFallbackEnded, RETRY_DELAY);
	} else {
		// A server restart looks like a broken file, so only a second error skips the video
		const isBroken = retryAttempts > 0;
		retryAttempts++;
		resumeTime = video.currentTime || resumeTime;
		retryLater(isBroken, isBroken ? RETRY_DELAY : 1000);
	}
};

// Browsers block autoplay with sound until the page was clicked once; OBS does not.
// Muted playback beats a frozen first frame there, and the controls can unmute.
const startPlayback = async () => {
	const video = videoRef.value;
	const load = loadId;
	try {
		await video.play();
	} catch (error) {
		if (error.name !== 'NotAllowedError' || load !== loadId) return;
		video.muted = true;
		await video.play().catch(() => {
			if (load !== loadId) return;
			stoppedWhileLoading = true;
			socket.emit('update_playing_state', false);
		});
	}
};

onMounted(async () => {
	if (!playerKey) {
		const storedHidden = localStorage.getItem('navbar_hidden');
		hideControls.value = storedHidden ? JSON.parse(storedHidden) : false;
		showControls.value = !hideControls.value;
	}
	emitter.$emit('navbar_update', hideControls.value);

	// window.obsstudio exists only inside OBS, and k mode means the player is already set up there
	showObsHint.value = !window.obsstudio && !hideControls.value && !localStorage.getItem(OBS_HINT_KEY);

	const video = videoRef.value;
	video.addEventListener('timeupdate', onTimeUpdate);
	video.addEventListener('ended', onEnded);
	video.addEventListener('playing', onPlaying);
	video.addEventListener('pause', onPause);
	video.addEventListener('seeking', onSeeking);
	video.addEventListener('error', onError);

	window.addEventListener('keypress', handleKeyPress);

	socket.emit('player_register');
	obsControl = controlObs({
		onResolved: () => {
			// Viewers are looking at the player again, so do not leave them waiting for the next retry
			if (stalledChecks > 1) socketHandlers.refresh_video();
			stalledChecks = 0;
		},
		onRestarted: () => seek(0),
	});

	const { progress } = await asyncEmit('request_video_time').catch(() => ({}));
	if (unmounted) return;

	// A skip or refresh from the dashboard may have started a load in the meantime
	if (!loadId) {
		resumeTime = progress || 0;
		fetchVideo();
	}
	startFreezeCheck();
});

// Before unmount, while the <video> still exists: its last events must not reach the handlers
onBeforeUnmount(() => {
	unmounted = true;
	startLoad();
	// Only the player hides it
	emitter.$emit('navbar_update', false);

	const video = videoRef.value;
	video?.removeEventListener('timeupdate', onTimeUpdate);
	video?.removeEventListener('ended', onEnded);
	video?.removeEventListener('playing', onPlaying);
	video?.removeEventListener('pause', onPause);
	video?.removeEventListener('seeking', onSeeking);
	video?.removeEventListener('error', onError);

	obsControl?.stop();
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
	stoppedWhileLoading = false;
	freezeCounter = 0;
	playedSeconds = 0;
	lastTime = NaN;
};

const fetchVideo = async (nextVideo = false) => {
	const load = startLoad();
	const next = nextVideo || Boolean(advancing && playId);
	if (next) obsControl?.videoEnded();
	advancing = next;

	clearSource();
	currentVideo.value = {};
	isFallback = false;
	if (next) resumeTime = 0;

	try {
		const response = await queue(
			next ? 'next' : 'current',
			next ? { method: 'POST', json: { playId } } : { method: 'GET' },
		);
		const video = response.status === 200 ? await response.json() : null;
		if (load !== loadId) return;
		advancing = false;

		if (!video) {
			retryLater(next);
			return;
		}

		currentVideo.value = video;
		if (next || playId !== video.play_id) retryAttempts = 0;
		playId = video.play_id;
		playVideo(load);
	} catch {
		if (load !== loadId) return;
		advancing = false;
		retryLater(next);
	}
};

const playFile = url => {
	const video = videoRef.value;
	// A media fragment makes the browser start at the resume point without a separate seek
	video.src = resumeTime > 0 ? `${url}#t=${resumeTime}` : url;
	startPlayback();
};

const playDash = (mpdUrl, load) => new Promise((resolve, reject) => {
	dash = MediaPlayer().create();

	dash.on(MediaPlayer.events.STREAM_INITIALIZED, () => {
		if (load === loadId) resumeTime = 0;
		resolve();
	});
	dash.on(MediaPlayer.events.PLAYBACK_NOT_ALLOWED, () => {
		if (load === loadId) startPlayback();
	});
	// Only errors before the stream starts reject; later ones are left to the freeze check.
	// After a fatal one dash.js removes the source, and the position is lost with it.
	dash.on(MediaPlayer.events.ERROR, error => {
		if (load === loadId && !isLoading) resumeTime = videoRef.value.currentTime;
		reject(error);
	});

	dash.initialize(videoRef.value, mpdUrl, true, resumeTime > 0 ? resumeTime : undefined);
});

const playVideo = async load => {
	if (!videoRef.value) return;

	try {
		if (currentVideo.value.source_type === 'local' && currentVideo.value.stream_url) {
			playFile(currentVideo.value.stream_url);
		} else if (currentVideo.value.source_type === 'youtube' && currentVideo.value.id) {
			const videoQuality = currentVideo.value.video_quality || 1080;
			const source = await ky.get('youtube/get-source', {
				searchParams: { videoId: currentVideo.value.id, videoQuality },
			}).json();
			if (load !== loadId) return;

			if (source.type === 'file') playFile(`${API_URL}api/${source.path}`);
			else await playDash(`${API_URL}api/${source.path}`, load);
		}
	} catch (error) {
		if (load !== loadId) return;

		console.error('Error during playVideo execution:', error);
		isLoading = false;

		const health = await ky.get('youtube/health').json().catch(() => null);
		if (load !== loadId) return;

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
			retryLater(false, PROBLEM_RETRY_DELAY);
			return;
		}

		problemRetries = 0;
		// Without an answer the server is down, which says nothing about the video
		retryLater(Boolean(health));
	}
};

// Stays on local videos until the problem is fixed (new cookies, an update) or someone skips;
// the YouTube video stays first in the queue.
const playFallback = async () => {
	const load = startLoad();

	try {
		const video = await queue('fallback').json();
		if (load !== loadId) return;

		clearSource();
		isFallback = true;
		currentVideo.value = video;
		await playVideo(load);
	} catch {
		if (load !== loadId) return;

		playbackProblem.value = 'YouTube playback is broken and no local video could be played. Retrying in 30 seconds.';
		retryLater(false, PROBLEM_RETRY_DELAY);
	}
};

const onFallbackEnded = async () => {
	obsControl?.videoEnded();
	const load = loadId;
	const health = await ky.get('youtube/health').json().catch(() => null);
	if (load !== loadId) return;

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
		// Without a playId the server always advances, on top of the players that did send one.
		// Only a queue saved by an old version has a loaded video without a playId.
		fetchVideo(Boolean(playId || currentVideo.value.id));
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

	freezeCheckInterval = setInterval(() => {
		const video = videoRef.value;
		// A <video> is also paused before it starts, and without a source (0) after dash.js gave up
		const stopped = video.paused && (isLoading ? stoppedWhileLoading : video.networkState !== 0);
		if (retryTimer || !stopped) stalledChecks++;
		// Loading the next video takes a few seconds
		if (stalledChecks > 5) recoveredSeconds = 0;
		if (stalledChecks >= MAX_STALLED_CHECKS) {
			stalledChecks = 0;
			obsControl?.showFallbackScene();
		}

		if (retryTimer || !currentVideo.value.id || stopped || video.ended) {
			freezeCounter = 0;
			return;
		}

		freezeCounter++;
		if (freezeCounter <= 20) return;

		if (isFallback) {
			freezeCounter = 0;
			onFallbackEnded();
		} else if (retryAttempts >= 3) {
			fetchVideo(true);
		} else {
			retryAttempts++;
			resumeTime = video.currentTime || resumeTime;
			fetchVideo();
		}
	}, 3000);
};
</script>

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
  width: 100%;
  height: calc(100dvh - var(--v-layout-top, 0px) - var(--v-layout-bottom, 0px));
  object-fit: contain;
  background-color: #000;
}
</style>
