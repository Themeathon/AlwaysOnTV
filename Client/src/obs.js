import { socket } from '@/socket';

// "Page permissions" of the browser source: https://github.com/obsproject/obs-browser#control-obs
const LEVEL_READ_USER = 2;
const LEVEL_ADVANCED = 4;
const LEVEL_ALL = 5;

const CHECK_INTERVAL = 5 * 1000;
const START_RETRY_DELAY = 60 * 1000;
// Long after a failed restart nobody expects the stream to go live by itself any more
const START_RETRY_PERIOD = 10 * 60 * 1000;
// After a stream that ended by itself
const LOST_START_DELAY = 10 * 1000;
// Saved, so a page reload neither resets the uptime nor leaves the stream off
const STREAM_KEY = 'obs_stream';

// Never answers in OBS docks, which have the same functions but no permissions
const ask = name => new Promise(resolve => { window.obsstudio[name](resolve); });

const loadStream = () => JSON.parse(localStorage.getItem(STREAM_KEY)) ?? {};
const saveStream = stream => localStorage.setItem(STREAM_KEY, JSON.stringify(stream));

// Lets the player page control the OBS it runs in; returns null in a normal browser
export function controlObs({ onResolved, onRestarted }) {
	const obs = window.obsstudio;
	if (!obs?.getControlLevel) return null;

	let settings = null;
	let level = 0;
	let isActive = true;
	let stopped = false;
	let isLive = false;
	let stopRequested = false;

	const register = async () => {
		level = await ask('getControlLevel');
		const scenes = level >= LEVEL_READ_USER ? await ask('getScenes') : [];
		if (stopped) return;

		socket.emit('obs_player', { level, scenes });
		socket.emit('obs_state');
	};

	const onState = state => {
		const incident = settings?.incident;
		settings = state;
		if (!incident || state.incident) return;

		obs.setCurrentScene(incident.scene);
		onResolved();
	};

	const onActiveChanged = ({ detail }) => {
		isActive = detail.active;
	};

	const onStreamingStarted = () => {
		isLive = true;

		const { rewind, ...stream } = loadStream();
		if (!rewind) return;
		saveStream(stream);
		onRestarted();
	};

	// OBS announces every stop that someone asked for, but not the end of a stream that broke
	const onStreamingStopping = () => {
		stopRequested = true;
		// Asked for while we were starting the stream again, so it was not us
		if (loadStream().offAt) saveStream({});
	};

	const onStreamingStopped = () => {
		const isLost = isLive && !stopRequested;
		isLive = false;
		stopRequested = false;
		if (!isLost || loadStream().restarting) return;

		socket.emit('obs_stream', 'ended');
		if (!settings?.auto_start_enabled || level < LEVEL_ALL) return;

		const now = Date.now();
		saveStream({ restarting: true, lost: true, offAt: now, startAt: now + LOST_START_DELAY });
	};

	// Opening OBS again must not start a stream
	const onExit = () => {
		stopRequested = true;
		saveStream({});
	};

	const checkStream = async ({ videoEnded = false } = {}) => {
		if (!settings || level < LEVEL_ALL) return;

		const { streaming } = await ask('getStatus');
		if (stopped) return;

		const now = Date.now();
		const interval = settings.restart_enabled && settings.restart_minutes * 60 * 1000;
		const maxWait = settings.restart_wait_enabled ? settings.restart_max_wait_minutes * 60 * 1000 : 0;
		const pause = settings.restart_pause_seconds * 1000;
		let stream = loadStream();
		let action = null;

		if (streaming) {
			isLive = true;
			if (stream.lost) socket.emit('obs_stream', 'back');
			if (!stream.startedAt || stream.offAt) stream = { startedAt: now };

			const overtime = now - stream.startedAt - interval;
			// A second stop request would make OBS cut the stream off hard
			if (interval && !stream.restarting && overtime >= (videoEnded ? 0 : maxWait)) {
				stream.restarting = true;
				// The next video begins while the stream is off, so viewers would miss its start
				stream.rewind = videoEnded && maxWait > 0;
				action = 'stopStreaming';
			}
		} else if (stream.restarting) {
			stream.offAt ??= now;
			stream.startAt ??= now + pause;
			if (now - stream.offAt > pause + START_RETRY_PERIOD) {
				stream = {};
				socket.emit('obs_stream', 'failed');
			} else if (now >= stream.startAt) {
				stream.startAt = now + START_RETRY_DELAY;
				action = 'startStreaming';
			}
		} else {
			stream = {};
		}

		saveStream(stream);
		if (action) obs[action]();
	};

	const obsEvents = {
		obsSceneListChanged: register,
		obsSourceActiveChanged: onActiveChanged,
		obsStreamingStarted: onStreamingStarted,
		obsStreamingStopping: onStreamingStopping,
		obsStreamingStopped: onStreamingStopped,
		obsExit: onExit,
	};

	socket.on('connect', register);
	socket.on('obs_state', onState);
	for (const [event, handler] of Object.entries(obsEvents)) window.addEventListener(event, handler);
	const timer = setInterval(checkStream, CHECK_INTERVAL);
	register();

	return {
		// Works without the server too, which may be the very thing that broke; the report is sent once it is back
		async showFallbackScene() {
			const scene = settings?.fallback_enabled && settings.fallback_scene;
			// Someone who switched to another scene must not be thrown out of it
			if (!scene || level < LEVEL_ADVANCED || !isActive) return;

			const [scenes, current] = await Promise.all([ask('getScenes'), ask('getCurrentScene')]);
			if (stopped || current.name === scene || !scenes.includes(scene)) return;

			obs.setCurrentScene(scene);
			socket.emit('obs_stuck', current.name);
		},
		videoEnded: () => checkStream({ videoEnded: true }),
		videosPlay() {
			if (settings?.incident && settings.auto_resolve_enabled) socket.emit('obs_resolve');
		},
		stop() {
			stopped = true;
			clearInterval(timer);
			socket.off('connect', register);
			socket.off('obs_state', onState);
			for (const [event, handler] of Object.entries(obsEvents)) window.removeEventListener(event, handler);
		},
	};
}
