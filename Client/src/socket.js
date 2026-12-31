import { io } from 'socket.io-client';
import { reactive } from 'vue';

import { getPassword } from '@/password';

export const state = reactive({
	connected: false,
	currentTime: 0,
	videoLength: 0,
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
});

socket.on('disconnect', () => {
	state.connected = false;
});

socket.on('time_update', (newTime, videoLength) => {
	state.currentTime = newTime;
	state.videoLength = videoLength;
});
