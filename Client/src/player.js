import { computed, onBeforeUnmount, reactive, ref } from 'vue';

import ky, { getErrorMessage } from '@/ky';
import { asyncEmit, socket } from '@/socket';
import { sheet } from '@/touch';
import { countVideos, listTitles } from '@/utils';

// Queue, history and playback, shared by the parts of the dashboard. Only kept up to date between usePlayer() and its unmount.
export const queue = ref({ items: [] });
export const history = ref([]);
// The first random videos that play after the queue, and how many there are. Only while the schedule is on.
const nothingPlanned = () => ({ count: 0, items: [] });
export const planned = ref(nothingPlanned());
export const isLoaded = ref(false);
export const progress = ref(0);
export const length = ref(0);
export const isPlaying = ref(false);
const isActive = ref(false);
// A skip, seek or refresh is on its way to the player
export const isWaiting = ref(false);
// The server is getting the next video ready before it skips
export const isPreparing = ref(false);
export const message = reactive({ show: false, text: '' });
// Name of the open queue dialog
export const dialog = reactive({ name: '' });

export const current = computed(() => queue.value.current_video || {});
export const disabled = computed(() => !isActive.value || !current.value.id);
export const disabledReason = computed(() => (!isActive.value ? 'Video player is not active' : disabled.value ? 'No video is currently loaded' : ''));

export const short = seconds => {
	if (seconds < 60) return `${Math.floor(seconds)} s`;
	return `${seconds >= 3600 ? `${Math.floor(seconds / 3600)} h ` : ''}${Math.floor(seconds / 60) % 60} min`;
};
// Local videos have no length until they were scanned or played
export const lengthOf = video => (video?.length ? short(video.length) : 'Unknown length');
export const gameOf = video => video?.game?.title || video?.gameId;
export const join = (...parts) => parts.filter(Boolean).join(' · ');
export const queueLength = computed(() => short(queue.value.items.reduce((sum, video) => sum + (video?.length || 0), 0)));
export const timeLeft = computed(() => Math.max(0, length.value - progress.value));

const clockFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const playedAt = ({ played_at }) => (Date.parse(played_at) ? clockFormat.format(new Date(played_at)) : '');

// The end of the current video only moves when it is off by this much, so the rows do not change every second
const END_TOLERANCE = 15 * 1000;
const currentEnd = ref(0);
const updateEnd = () => {
	const end = Date.now() + timeLeft.value * 1000;
	if (Math.abs(end - currentEnd.value) > END_TOLERANCE) currentEnd.value = end;
};
// Start and end of each video if the list follows the current one. `day` is only set on the first video of a day.
export const schedule = list => {
	let end = currentEnd.value;
	let lastDay = '';
	return list.map(video => {
		const start = end;
		end += (video?.length || 0) * 1000;
		const day = dayFormat.format(start);
		const isNewDay = day !== lastDay;
		lastDay = day;
		return { start: clockFormat.format(start), end: clockFormat.format(end), day: isNewDay ? day : '' };
	});
};

const say = text => { Object.assign(message, { text, show: true }); };
const run = async (request, text) => {
	const opened = dialog.name;
	try {
		await request;
		if (dialog.name === opened) dialog.name = '';
		say(text);
	} catch (error) {
		say(await getErrorMessage(error));
	}
};

// A second click before the new order has arrived would move the wrong video
let isMoving = false;
export const move = async (index, newIndex, text) => {
	if (isMoving) return;
	isMoving = true;
	await run(ky.post('queue', { json: { index, newIndex } }), text ?? `Moved video from position ${index + 1} to ${newIndex + 1}.`);
	isMoving = false;
};
export const toStart = index => move(index, 'start', 'Successfully moved the video to the beginning.');
const toEnd = index => move(index, 'end', 'Successfully moved the video to the end.');
const remove = index => run(ky.delete(`queue/${index}`), 'Successfully deleted video from queue.');
export const clear = () => run(ky.delete('queue'), 'Successfully cleared the queue.');
export const addVideo = ({ id }) => run(ky.put('queue/video', { json: { videoId: id } }), 'Successfully added video to queue.');
export const addPlaylist = id => run(ky.put('queue/playlist', { json: { playlistId: id } }), 'Successfully added playlist to queue.');
export const addRandom = amount => run(ky.put('queue/random', { json: { amount } }), `Successfully added ${amount} random ${amount === 1 ? 'video' : 'videos'}.`);
// One after the other, since the server takes one video per request and the order counts
export const addVideos = async videos => {
	const failed = [];
	let reason;
	for (const video of videos) {
		try {
			await ky.put('queue/video', { json: { videoId: video.id } });
		} catch (error) {
			failed.push(video.title);
			reason ??= await getErrorMessage(error);
		}
	}
	if (!failed.length) say(`Successfully added ${countVideos(videos.length)} to queue.`);
	else say(`Added ${videos.length - failed.length} of ${countVideos(videos.length)} to queue. Failed: ${listTitles(failed)}. ${reason}`);
};

// A skip waits up to 15 seconds for the next video
export const WAIT_LIMIT = 20 * 1000;
let waitTimer;
// After a seek or refresh any position will do, after a skip only the start of the next video
let acceptsAnyPosition = false;
const stopWaiting = () => {
	clearTimeout(waitTimer);
	isWaiting.value = acceptsAnyPosition = false;
};
const startWaiting = (anyPosition = false) => {
	clearTimeout(waitTimer);
	isWaiting.value = true;
	acceptsAnyPosition ||= anyPosition;
	waitTimer = setTimeout(stopWaiting, WAIT_LIMIT);
};

// Positions sent before the player got the seek still come in for a moment
const SEEK_DELAY = 1000;
const SEEK_TOLERANCE = 2;
let lastSeek = { time: 0, sentAt: 0 };
const isBeforeSeek = time => Date.now() - lastSeek.sentAt < SEEK_DELAY && Math.abs(time - lastSeek.time) > SEEK_TOLERANCE;

export const togglePlaying = () => { if (!disabled.value) socket.emit('update_playing_state', !isPlaying.value); };
export const skip = () => {
	if (disabled.value) return;
	startWaiting();
	socket.emit('skip_video');
};
export const refresh = () => {
	if (disabled.value) return;
	startWaiting(true);
	socket.emit('refresh_video');
};
export const seek = time => {
	if (disabled.value) return;
	startWaiting(true);
	progress.value = time;
	lastSeek = { time, sentAt: Date.now() };
	updateEnd();
	socket.emit('set_video_time', time);
};

const watchOnYouTube = video => video.id && video.source_type !== 'local'
	&& { title: 'Watch On YouTube', prependIcon: 'mdi-youtube', href: `https://youtu.be/${video.id}`, target: '_blank' };
export const queueActions = (video, index) => [
	{ title: 'Move To Top', prependIcon: 'mdi-arrow-collapse-up', onClick: () => toStart(index) },
	{ title: 'Move To Bottom', prependIcon: 'mdi-arrow-collapse-down', onClick: () => toEnd(index) },
	watchOnYouTube(video),
	{ title: 'Delete From Queue', prependIcon: 'mdi-delete-outline', color: 'error', onClick: () => remove(index) },
];
export const historyActions = video => [
	{ title: 'Queue Video', prependIcon: 'mdi-playlist-play', onClick: () => addVideo(video) },
	watchOnYouTube(video),
];

// Goes up with every list, so that an older answer that arrives late is dropped
let listVersion = 0;
const setLists = (newQueue, newHistory) => {
	listVersion++;
	const isNewPlay = newQueue.current_video?.play_id !== current.value.play_id;
	queue.value = newQueue;
	history.value = newHistory.items.filter(video => video?.id);
	isLoaded.value = true;
	// What it is about may have moved to another position
	sheet.open = false;
	if (isNewPlay) {
		progress.value = 0;
		length.value = current.value.length || 0;
		lastSeek.sentAt = 0;
		updateEnd();
	}
	if (!current.value.id) stopWaiting();
};
const loadLists = async () => {
	const version = ++listVersion;
	const oldPlan = planned.value;
	const [newQueue, newHistory] = await Promise.all([ky.get('queue').json(), ky.get('history').json()]);
	if (version !== listVersion) return;
	// Unless the server has sent a newer one meanwhile
	if (planned.value === oldPlan) planned.value = newQueue.planned ?? nothingPlanned();
	setLists(newQueue, newHistory);
};

let isLoading = false;
// Goes up when the dashboard closes, so that a load still running does not change the next visit
let visit = 0;
const load = async () => {
	// The first connection often comes while the page is loading already
	if (isLoading) return;
	isLoading = true;
	const startedIn = visit;
	startWaiting();
	try {
		await loadLists();
		const state = await asyncEmit('request_video_time');
		if (startedIn !== visit) return;
		isActive.value = Boolean(state.playerActive);
		progress.value = Math.round(state.progress || 0);
		length.value = current.value.length || state.length || 0;
		updateEnd();
	} catch (error) {
		const text = await getErrorMessage(error);
		if (startedIn === visit) say(text);
	} finally {
		if (startedIn === visit) {
			isLoading = false;
			stopWaiting();
		}
	}
};

const socketHandlers = {
	// Also after a lost connection, which may have missed changes
	connect: load,
	player_status: ({ active }) => {
		isActive.value = Boolean(active);
		if (active) return;
		isPlaying.value = false;
		stopWaiting();
	},
	update_dashboard: update => {
		isActive.value = true;
		isPlaying.value = update.isPlaying;
		if (isBeforeSeek(update.time)) return;
		if (update.time <= 1 || acceptsAnyPosition) stopWaiting();
		progress.value = Math.round(update.time);
		length.value = update.length;
		updateEnd();
	},
	update_playing_state: playing => { isPlaying.value = playing; },
	skip_preparing: preparing => { isPreparing.value = preparing; },
	next_video: async () => {
		if (isActive.value) startWaiting();
		try {
			await loadLists();
		} catch (error) {
			say(await getErrorMessage(error));
		} finally {
			if (disabled.value) stopWaiting();
		}
	},
	plan_update: plan => { planned.value = plan; },
	queue_history_update: update => setLists(update.queue, update.history),
};

// For the dashboard. Nothing listens or loads while another page is open, such as the player inside OBS.
export const usePlayer = () => {
	queue.value = { items: [] };
	history.value = [];
	planned.value = nothingPlanned();
	progress.value = length.value = 0;
	isLoaded.value = isPlaying.value = isActive.value = isPreparing.value = message.show = false;
	dialog.name = '';
	currentEnd.value = Date.now();

	for (const [event, handler] of Object.entries(socketHandlers)) socket.on(event, handler);
	// While the video is paused, everything after it moves back
	const timer = setInterval(updateEnd, END_TOLERANCE);
	load();

	onBeforeUnmount(() => {
		for (const [event, handler] of Object.entries(socketHandlers)) socket.off(event, handler);
		clearInterval(timer);
		stopWaiting();
		listVersion++;
		visit++;
		isLoading = false;
		sheet.open = false;
	});
};
