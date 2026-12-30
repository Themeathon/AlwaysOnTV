import { ref } from 'vue';

import ky from '@/ky';

const POLL_INTERVAL = 2000;

const status = ref(null);
const isUpdating = ref(false);
const error = ref('');

const wait = ms => new Promise(resolve => {
	setTimeout(resolve, ms);
});

export async function fetchReleaseUpdateStatus() {
	try {
		status.value = await ky.get('update/release').json();
	} catch {
		status.value = null;
	}
}

async function poll() {
	let sawRestart = false;

	for (;;) {
		await wait(POLL_INTERVAL);

		try {
			const current = await ky.get('update/release').json();

			if (sawRestart && !current.restarting) return window.location.reload();

			status.value = current;
			if (current.restarting) sawRestart = true;
			else if (!current.running) return;
		} catch {
			if (status.value?.restarting) sawRestart = true;
		}
	}
}

export async function startReleaseUpdate() {
	if (isUpdating.value) return;

	try {
		isUpdating.value = true;
		error.value = '';
		status.value = await ky.post('update/release').json();
		await poll();

		if (status.value?.error) error.value = status.value.error;
	} catch (err) {
		error.value = err.message;
	} finally {
		isUpdating.value = false;
	}
}

export function useReleaseUpdate() {
	return { status, isUpdating, error, fetchReleaseUpdateStatus, startReleaseUpdate };
}
