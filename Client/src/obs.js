import { socket } from '@/socket';

// "Page permissions" of the browser source: https://github.com/obsproject/obs-browser#control-obs
const LEVEL_READ_USER = 2;
const LEVEL_ADVANCED = 4;

// Never answers in OBS docks, which have the same functions but no permissions
const ask = name => new Promise(resolve => { window.obsstudio[name](resolve); });

// Lets the player page control the OBS it runs in; returns null in a normal browser
export function controlObs({ onResolved }) {
	const obs = window.obsstudio;
	if (!obs?.getControlLevel) return null;

	let settings = null;
	let level = 0;
	let isActive = true;
	let stopped = false;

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

	const obsEvents = {
		obsSceneListChanged: register,
		obsSourceActiveChanged: onActiveChanged,
	};

	socket.on('connect', register);
	socket.on('obs_state', onState);
	for (const [event, handler] of Object.entries(obsEvents)) window.addEventListener(event, handler);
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
		videosPlay() {
			if (settings?.incident && settings.auto_resolve_enabled) socket.emit('obs_resolve');
		},
		stop() {
			stopped = true;
			socket.off('connect', register);
			socket.off('obs_state', onState);
			for (const [event, handler] of Object.entries(obsEvents)) window.removeEventListener(event, handler);
		},
	};
}
