import { io } from 'socket.io-client';
import { reactive } from 'vue';

import { getPassword } from '@/password';

export const state = reactive({
	connected: false,
	currentTime: 0,
	videoLength: 0,
	// OBS settings, the open incident and the player inside OBS, as the server last sent them
	obs: null,
});

export const socket = io({
	auth: cb => cb({ password: getPassword() }),
});

export function ensureSocketConnected() {
	// Connecting again while already connecting makes the server drop the socket
	if (!socket.active) socket.connect();
}

export async function asyncEmit(eventName, data) {
	return new Promise((resolve, reject) => {
		const onAnswer = result => {
			clearTimeout(timeout);
			socket.off(eventName, onAnswer);
			resolve(result);
		};
		const timeout = setTimeout(() => {
			socket.off(eventName, onAnswer);
			reject(new Error(`The server did not answer "${eventName}" in time`));
		}, 1000);

		socket.on(eventName, onAnswer);
		socket.emit(eventName, data);
	});
}

socket.on('connect', () => {
	state.connected = true;
	socket.emit('obs_state');
});

socket.on('disconnect', () => {
	state.connected = false;
});

socket.on('obs_state', obs => {
	state.obs = obs;
});

socket.on('time_update', (newTime, videoLength) => {
	state.currentTime = newTime;
	state.videoLength = videoLength;
});
