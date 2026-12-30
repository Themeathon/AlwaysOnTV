import { ref } from 'vue';

import ky from '@/ky';

const POLL_INTERVAL = 2000;

// Shared by the banner and Settings > Updates, so both show the same running update
const status = ref(null);
const isUpdating = ref(false);
const error = ref('');

const wait = ms => new Promise(resolve => {
	setTimeout(resolve, ms);
});

async function poll() {
	let sawRestart = false;

	for (;;) {
		await wait(POLL_INTERVAL);

		try {
			const current = await ky.get('update/self').json();

			// A fresh server process reports an idle status after the restart
			if (sawRestart && !current.restarting) return window.location.reload();

			status.value = current;
			if (current.restarting) sawRestart = true;
			else if (!current.running) return;
		} catch {
			// The server is down while it restarts
			if (status.value?.restarting) sawRestart = true;
		}
	}
}

export async function startSelfUpdate() {
	if (isUpdating.value) return;

	try {
		isUpdating.value = true;
		error.value = '';
		status.value = await ky.post('update/self').json();
		await poll();

		if (status.value?.error) error.value = status.value.error;
	} catch (err) {
		error.value = err.message;
	} finally {
		isUpdating.value = false;
	}
}

export function useSelfUpdate() {
	return { status, isUpdating, error, startSelfUpdate };
}
