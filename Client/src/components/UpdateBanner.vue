<template>
	<v-alert
		v-if="releaseUpdate.status.value?.last_rollback && !rollbackDismissed"
		color="warning"
		variant="tonal"
		icon="mdi-backup-restore"
		density="compact"
		class="ma-2"
		closable
		@click:close="rollbackDismissed = true"
	>
		Auto-update
		<template v-if="releaseUpdate.status.value.last_rollback.to_version">
			from <strong>v{{ releaseUpdate.status.value.last_rollback.from_version }}</strong>
			to <strong>{{ releaseUpdate.status.value.last_rollback.to_version }}</strong>
		</template>
		failed. Reason: {{ releaseUpdate.status.value.last_rollback.reason }}
	</v-alert>

	<v-alert
		v-if="backup && backup.path !== closedBackup"
		color="success"
		variant="tonal"
		icon="mdi-check-circle-outline"
		density="compact"
		class="ma-2"
		closable
		@click:close="closeBackupNotice"
	>
		AlwaysOnTV was updated. Your data from before{{ backup.from_version ? ` (v${backup.from_version})` : '' }} is saved in
		<code class="text-break">{{ backup.path }}</code>.
		<a
			:href="GO_BACK_URL"
			target="_blank"
			rel="noopener"
		>How to go back</a>
	</v-alert>

	<v-alert
		v-if="update?.update_available"
		color="primary"
		variant="tonal"
		icon="mdi-update"
		density="compact"
		class="ma-2"
	>
		<div class="d-flex flex-wrap align-center ga-2">
			<span class="flex-grow-1">
				A new AOTV update is available: <strong>{{ update.latest_version }}</strong>
				(installed: v{{ update.current_version }})
				<span
					v-if="releaseUpdate.isUpdating.value && releaseUpdate.status.value?.step"
					class="ml-2 text-caption"
				>
					{{ releaseUpdate.status.value.step }}...
				</span>
			</span>

			<v-tooltip
				:disabled="update.can_auto_update"
				:text="update.auto_update_blocked_reason || 'Auto-update unavailable'"
				location="bottom"
			>
				<template #activator="{ props }">
					<span v-bind="props">
						<v-btn
							:disabled="!update.can_auto_update"
							:loading="releaseUpdate.isUpdating.value"
							color="primary"
							variant="flat"
							size="small"
							prepend-icon="mdi-cloud-download"
							@click="confirmAutoDialog = true"
						>
							Auto Update
						</v-btn>
					</span>
				</template>
			</v-tooltip>
			<!-- Nobody can open the tooltip on a touch screen -->
			<span
				v-if="isTouch && !update.can_auto_update"
				class="text-caption"
			>
				{{ update.auto_update_blocked_reason || 'Auto-update unavailable' }}
			</span>

			<v-btn
				variant="tonal"
				size="small"
				prepend-icon="mdi-github"
				@click="manualDialog = true"
			>
				Manual Update
			</v-btn>

			<v-btn
				:loading="isDismissing"
				:disabled="releaseUpdate.isUpdating.value"
				variant="text"
				size="small"
				@click="dismiss"
			>
				Don't remind me of this update
			</v-btn>
		</div>

		<div
			v-if="update.can_auto_update && update.latest_version.includes('-')"
			class="text-caption mt-1"
		>
			This is a beta version. Auto Update first saves your data in the folder <code>backups</code>, so you can go back to v{{ update.current_version }}.
			<a
				:href="GO_BACK_URL"
				target="_blank"
				rel="noopener"
			>How to go back</a>
		</div>

		<div
			v-if="releaseUpdate.error.value"
			class="text-caption text-error mt-1"
		>
			Auto-update failed (nothing was changed): {{ releaseUpdate.error.value }}
		</div>
	</v-alert>

	<v-dialog
		v-model="confirmAutoDialog"
		max-width="480"
	>
		<v-card>
			<v-card-title>Auto Update to {{ update?.latest_version }}</v-card-title>
			<v-card-text>
				<p class="mb-2">
					AlwaysOnTV will save a copy of your <code>data/</code> folder in <code>backups/</code>, download and verify
					<strong>{{ update?.latest_version }}</strong>, migrate your database and settings if needed, and restart.
				</p>
				<p class="text-caption text-medium-emphasis">
					Playback will pause briefly during the restart. If the new version fails to start, AlwaysOnTV automatically rolls back to v{{ update?.current_version }}.
				</p>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="confirmAutoDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					prepend-icon="mdi-cloud-download"
					@click="confirmAutoUpdate"
				>
					Start Auto Update
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="manualDialog"
		max-width="520"
	>
		<v-card>
			<v-card-title>Manual Update to {{ update?.latest_version }}</v-card-title>
			<v-card-text>
				<template v-if="update?.install_type === 'source'">
					<p class="mb-2">
						This instance is running from a source checkout. To update while keeping all your data:
					</p>
					<pre class="pa-2 rounded bg-surface-variant text-caption">git pull &amp;&amp; npm run setup</pre>
				</template>
				<template v-else>
					<p class="mb-2">
						To update manually without losing your videos, playlists, thumbnails, cookies, or settings:
					</p>
					<ol class="pl-5 text-body-2">
						<li class="mb-1">
							Download and extract <strong>{{ update?.latest_version }}</strong> from GitHub.
						</li>
						<li class="mb-1">
							Copy your existing <code>data/</code> folder into the new release folder.
						</li>
						<li>
							Run <code>npm run setup</code> and start AlwaysOnTV with <code>npm start</code>. Any schema changes migrate automatically on startup.
						</li>
					</ol>
					<p class="mt-2">
						Keep the old folder. With it you can go back if something doesn't work.
					</p>
				</template>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="manualDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					:href="update?.url"
					target="_blank"
					rel="noopener"
					color="primary"
					variant="flat"
					prepend-icon="mdi-github"
				>
					Open GitHub Release
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';

import emitter from '@/event-bus';
import ky from '@/ky';
import { useReleaseUpdate } from '@/releaseUpdate';
import { useTouch } from '@/touch';
import { GO_BACK_URL } from '@/utils';

// Only asks the local server, which itself checks GitHub every hour
const REFRESH_INTERVAL = 60 * 60 * 1000;

const isTouch = useTouch();
const update = ref(null);
const isDismissing = ref(false);
const confirmAutoDialog = ref(false);
const manualDialog = ref(false);
const rollbackDismissed = ref(false);
const releaseUpdate = useReleaseUpdate();
const backup = computed(() => releaseUpdate.status.value?.last_backup);
const closedBackup = ref(localStorage.getItem('closed_backup_notice'));
let timer = null;

const closeBackupNotice = () => {
	closedBackup.value = backup.value.path;
	localStorage.setItem('closed_backup_notice', backup.value.path);
};

const fetchUpdate = async () => {
	try {
		update.value = await ky.get('update').json();
	} catch {
		update.value = null;
	}
};

const confirmAutoUpdate = () => {
	confirmAutoDialog.value = false;
	releaseUpdate.startReleaseUpdate();
};

const dismiss = async () => {
	try {
		isDismissing.value = true;
		await ky.post('update/dismiss', { json: { version: update.value.latest_version } });
		update.value = null;
	} finally {
		isDismissing.value = false;
	}
};

onMounted(() => {
	fetchUpdate();
	releaseUpdate.fetchReleaseUpdateStatus();
	timer = setInterval(fetchUpdate, REFRESH_INTERVAL);
	emitter.$on('update_settings_changed', fetchUpdate);
});

onUnmounted(() => {
	clearInterval(timer);
	emitter.$off('update_settings_changed', fetchUpdate);
});
</script>
