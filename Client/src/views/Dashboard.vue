<template>
	<v-container
		fluid
		class="page dashboard-page"
	>
		<v-tabs
			v-if="!isSplit"
			v-model="section"
			color="primary"
			grow
			class="flex-0-0 mb-3"
		>
			<v-tab
				value="queue"
				prepend-icon="mdi-playlist-play"
				:text="`Queue (${getQueueLength})`"
			/>
			<v-tab
				value="history"
				prepend-icon="mdi-history"
				:text="`History (${getHistoryLength})`"
			/>
		</v-tabs>

		<div class="dashboard">
			<v-card v-if="isSplit || section === 'queue'">
				<div class="d-flex flex-column h-100">
					<div class="mt-2 mb-3">
						<div class="d-flex align-center flex-wrap mr-4">
							<v-card-title
								v-if="isSplit"
								class="text-h3"
							>
								Queue
							</v-card-title>

							<v-spacer />

							<div class="queue-buttons d-flex flex-wrap justify-end ga-2 ml-4">
								<v-btn
									color="blue"
									variant="outlined"
									prepend-icon="mdi-plus"
									@click="openSelectVideoDialog"
								>
									Video
								</v-btn>

								<v-btn
									color="blue"
									variant="outlined"
									prepend-icon="mdi-plus"
									@click="openSelectPlaylistDialog"
								>
									Playlist
								</v-btn>

								<v-btn
									color="green"
									variant="outlined"
									prepend-icon="mdi-plus"
									@click="openAddRandomVideosDialog"
								>
									Random<span class="hide-on-phone">&nbsp;Videos</span>
								</v-btn>

								<v-btn
									color="red"
									variant="outlined"
									prepend-icon="mdi-delete"
									:disabled="isQueueEmpty"
									@click="deleteDialog = true"
								>
									Clear
								</v-btn>
							</div>
						</div>

						<v-card-subtitle v-if="isQueueEmpty">
							The queue is empty.
						</v-card-subtitle>
						<v-card-subtitle v-else>
							<strong>{{ getQueueLength }}</strong> {{ getQueueLength === 1 ? 'video' : 'videos' }} in the queue ·
							<strong>Estimated length:</strong> {{ queueLength }}
						</v-card-subtitle>

						<v-card-text class="pb-0">
							<v-row>
								<v-col cols="3">
									<v-img
										:src="currentVideo.thumbnail_url"
										:lazy-src="placeholderImage"
										:aspect-ratio="16/9"
										max-width="220"
										cover
										class="rounded"
									/>
								</v-col>
								<v-col
									cols="9"
									class="d-flex flex-column text-center"
								>
									<span class="text-h5 font-weight-medium clamp-2">{{ currentVideo.title }}</span>

									<v-slider
										v-model="sliderValue"
										class="mt-2"
										:min="0"
										:max="videoLength"
										:disabled="controlsDisabled || videoLoading"
										density="compact"
										hide-details
										thumb-label
										@start="sliderStartDrag"
										@end="sliderEndDrag"
									>
										<template #thumb-label="{}">
											{{ videoThumb }}
										</template>
									</v-slider>

									<span class="text-subtitle-1">{{ videoProgressString }}</span>

									<div class="d-flex flex-row">
										<v-spacer />
										<v-btn
											class="mr-2"
											:icon="videoPlaying ? 'mdi-pause' : 'mdi-play'"
											:disabled="controlsDisabled"
											:loading="videoLoading"
											@click="updatePlayingState"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												{{ controlsDisabledReason || (videoPlaying ? 'Pause' : 'Play') }}
											</v-tooltip>
											<v-icon />
										</v-btn>
										<v-btn
											class="mr-2"
											icon="mdi-skip-next"
											:disabled="controlsDisabled"
											:loading="videoLoading"
											@click="skipVideo"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												{{ controlsDisabledReason || 'Skip' }}
											</v-tooltip>
											<v-icon />
										</v-btn>
										<v-btn
											icon="mdi-refresh"
											:disabled="controlsDisabled"
											:loading="videoLoading"
											@click="refreshVideo"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												{{ controlsDisabledReason || 'Refresh' }}
											</v-tooltip>
											<v-icon />
										</v-btn>
										<v-spacer />
									</div>
								</v-col>
							</v-row>
						</v-card-text>
					</div>

					<v-divider thickness="3" />

					<v-card-text
						style="position: relative;"
						class="pa-2"
					>
						<v-virtual-scroll
							style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
							:items="queueData.items"
							item-height="100"
							class="px-2"
						>
							<template #default="{ item, index }">
								<QueueVideoItem
									:item="item || {}"
									:index="index"

									:loading="isLoading"
									:is-drag-source="draggedItem && draggedItemIndex === index"
									:is-drag-target="dragOverIndex === index && draggedItem && draggedItemIndex !== index"

									@open-edit-pos="openEditQueuePositionDialog"
									@delete-from-queue="deleteVideoFromQueue"
									@edit-pos-start="editQueuePositionStart"
									@edit-pos-end="editQueuePositionEnd"

									@drag-start="onDragStart"
									@drag-enter="onDragEnter"
									@drag-end="onDragEnd"
									@drop="onDrop"
								/>
							</template>
						</v-virtual-scroll>
					</v-card-text>
				</div>
			</v-card>
			<v-card v-if="isSplit || section === 'history'">
				<div class="d-flex flex-column h-100">
					<div class="mt-2 mb-3">
						<v-card-title
							v-if="isSplit"
							class="text-h3"
						>
							History
						</v-card-title>
						<v-card-subtitle v-if="isHistoryEmpty">
							The history is empty.
						</v-card-subtitle>
						<v-card-subtitle v-else>
							<strong>{{ getHistoryLength }}</strong> {{ getHistoryLength === 1 ? 'video' : 'videos' }} in the history
						</v-card-subtitle>
					</div>

					<v-divider thickness="3" />

					<v-card-text
						style="position: relative;"
					>
						<v-virtual-scroll
							style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
							:items="historyData.items.filter(video => video?.id)"
							item-height="100"
						>
							<template #default="{ item }">
								<v-list-item
									class="py-4"
									link
								>
									<v-list-item-title>
										{{ item.title }}
									</v-list-item-title>

									<v-list-item-subtitle>
										<strong>Game:</strong> {{ item.game?.title || item.gameId }}
										<br />
										<strong>Played At:</strong> {{ item.played_at }}
									</v-list-item-subtitle>

									<template #prepend>
										<v-img
											:src="item.thumbnail_url"
											:lazy-src="placeholderImage"
											:aspect-ratio="16/9"
											width="125"
											cover
											class="mr-5"
										/>

										<v-btn
											v-if="item.source_type !== 'local'"
											icon="mdi-youtube"
											size="x-small"
											variant="tonal"
											class="hide-on-phone mr-3"
											color="red"
											:href="'https://youtu.be/' + item.id"
											target="_blank"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												Watch On YouTube
											</v-tooltip>
											<v-icon />
										</v-btn>
									</template>

									<template #append>
										<ItemMenu
											class="phone-only"
											:actions="historyActionsFor(item)"
										/>
										<v-btn
											icon="mdi-clock-outline"
											size="x-small"
											color="orange-darken-4"
											variant="tonal"
											class="hide-on-phone mr-1"
											@click="addToQueueFromHistory(item.id)"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												Queue Video
											</v-tooltip>
											<v-icon />
										</v-btn>
									</template>
								</v-list-item>
							</template>
						</v-virtual-scroll>
					</v-card-text>
				</div>
			</v-card>
		</div>
	</v-container>

	<v-dialog
		v-model="editQueuePositionDialog"
		max-width="500"
	>
		<v-card>
			<v-card-title class="headline">
				Edit Position
			</v-card-title>
			<v-card-text>
				<v-text-field
					v-model.number="editQueuePositionInput"
					label="New Position"
					variant="solo-filled"
					hide-details
				/>
			</v-card-text>
			<v-card-actions>
				<v-btn
					color="red-darken-1"
					text
					@click="editQueuePositionDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="green-darken-1"
					text
					:loading="isLoading"
					@click="editQueuePosition"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<SelectVideoDialog
		ref="selectVideoDialog"
		@select-video="selectVideo"
	/>

	<SelectPlaylistDialog
		ref="selectPlaylistDialog"
		@select-playlist="selectPlaylist"
	/>

	<v-dialog
		v-model="confirmAddPlaylistDialog"
		width="auto"
		max-width="800"
	>
		<v-card>
			<v-card-title>Queue playlist</v-card-title>

			<v-card-text class="text-center">
				<h2>
					Do you really want to queue this playlist?
				</h2>

				<p>
					The estimated length is <strong>{{ selectedPlaylistLength }}</strong>
				</p>
			</v-card-text>

			<v-card-text class="text-center">
				<h2 class="pb-3">
					{{ selectedPlaylist.title }}
				</h2>

				<v-row>
					<v-spacer />

					<v-col cols="6">
						<v-img
							:src="selectedPlaylist.thumbnail_url"
							:lazy-src="placeholderImage"
							:aspect-ratio="16/9"
							width="300"
							cover
							class="mr-5"
						/>
					</v-col>

					<v-spacer />
				</v-row>
			</v-card-text>

			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="confirmAddPlaylistDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:loading="isLoading"
					@click="confirmPlaylist"
				>
					Add Playlist
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<AddRandomVideosDialog
		ref="addRandomVideosDialog"
		@add-random-videos="addRandomVideos"
	/>

	<v-dialog
		v-model="deleteDialog"
		width="auto"
	>
		<v-card>
			<v-card-title> Clearing the entire queue </v-card-title>
			<v-card-text>
				Do you really want to clear the entire queue?
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="deleteDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:loading="isLoading"
					@click="clearQueue"
				>
					Clear Queue
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-snackbar
		v-model="skipPreparing"
		:timeout="VIDEO_LOADING_TIMEOUT_MS"
		location="top"
	>
		<v-progress-circular
			indeterminate
			size="20"
			width="2"
			class="mr-3"
		/>
		Pre-loading next video. Please wait.
	</v-snackbar>

	<v-snackbar
		v-model="snackbar"
		timeout="3000"
	>
		{{ snackbarText }}

		<template #actions>
			<v-btn
				color="blue"
				variant="text"
				@click="snackbar = false"
			>
				Close
			</v-btn>
		</template>
	</v-snackbar>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useDisplay } from 'vuetify';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import ItemMenu from '@/components/ItemMenu.vue';
import AddRandomVideosDialog from '@/composables/AddRandomVideosDialog.vue';
import QueueVideoItem from '@/composables/QueueVideoItem.vue';
import SelectPlaylistDialog from '@/composables/SelectPlaylistDialog.vue';
import SelectVideoDialog from '@/composables/SelectVideoDialog.vue';
import { formatClock, formatLong } from '@/duration';
import ky, { getErrorMessage, isLoading } from '@/ky';
import { asyncEmit, socket } from '@/socket';

// Queue and history share the page on wide windows, otherwise each gets a tab
const { width } = useDisplay();
const isSplit = computed(() => width.value >= 1600);
const section = ref('queue');

const videoProgress = ref(0);
const videoLength = ref(0);
const videoPlaying = ref(false);
const playerActive = ref(false);

const currentVideo = computed(() => {
	return queueData.value.current_video;
});

const hasCurrentVideo = computed(() => {
	return Boolean(currentVideo.value?.id);
});

const controlsDisabled = computed(() => {
	return !playerActive.value || !hasCurrentVideo.value;
});

const controlsDisabledReason = computed(() => {
	if (!playerActive.value) return 'Video player is not active';
	if (!hasCurrentVideo.value) return 'No video is currently loaded';
	return '';
});

const videoThumb = computed(() => {
	return formatClock(sliderValue.value);
});

const videoProgressString = computed(() => {
	return `${videoThumb.value} / ${formatClock(videoLength.value)}`;
});

const queueLength = computed(() => {
	let total = 0;

	for (const video of queueData.value.items) {
		total += video?.length || 0;
	}

	return formatLong(total);
});

const sliderValue = ref(0);
const requestUpdate = ref(false);

// A skip waits up to 15 seconds for the next video
const VIDEO_LOADING_TIMEOUT_MS = 20_000;
let videoLoadingTimer = null;

const videoLoading = ref(false);
// The server is getting the next video ready before it skips
const skipPreparing = ref(false);

const stopVideoLoading = () => {
	if (videoLoadingTimer) {
		clearTimeout(videoLoadingTimer);
		videoLoadingTimer = null;
	}
	videoLoading.value = false;
	requestUpdate.value = false;
};

const startVideoLoading = ({ expectAnyUpdate = false } = {}) => {
	if (videoLoadingTimer) clearTimeout(videoLoadingTimer);
	videoLoading.value = true;
	if (expectAnyUpdate) requestUpdate.value = true;
	videoLoadingTimer = setTimeout(() => {
		stopVideoLoading();
	}, VIDEO_LOADING_TIMEOUT_MS);
};

const sliderDragging = ref(false);
const sliderStartDrag = () => {
	sliderDragging.value = true;
};

const sliderEndDrag = value => {
	sliderDragging.value = false;
	if (controlsDisabled.value) return;

	socket.emit('set_video_time', value);
	startVideoLoading({ expectAnyUpdate: true });
};

const skipVideo = () => {
	if (controlsDisabled.value) return;

	startVideoLoading();
	socket.emit('skip_video');
};

const refreshVideo = () => {
	if (controlsDisabled.value) return;

	startVideoLoading({ expectAnyUpdate: true });
	socket.emit('refresh_video');
};

const updatePlayingState = () => {
	if (controlsDisabled.value) return;

	socket.emit('update_playing_state', !videoPlaying.value);
};

const socketHandlers = {
	player_status: ({ active }) => {
		playerActive.value = Boolean(active);
		if (!playerActive.value) {
			videoPlaying.value = false;
			stopVideoLoading();
		}
	},
	update_dashboard: msg => {
		playerActive.value = true;

		if (msg.time <= 1 || requestUpdate.value) {
			stopVideoLoading();
		}

		videoProgress.value = Math.round(msg.time);
		videoLength.value = msg.length;

		videoPlaying.value = msg.isPlaying;

		if (sliderDragging.value) return;
		sliderValue.value = videoProgress.value;
	},
	update_playing_state: isPlaying => {
		videoPlaying.value = isPlaying;
	},
	skip_preparing: isPreparing => {
		skipPreparing.value = isPreparing;
	},
	next_video: async () => {
		if (playerActive.value) startVideoLoading();

		try {
			queueData.value = await ky.get('queue').json();
			historyData.value = await ky.get('history').json();
		} finally {
			if (!playerActive.value || !queueData.value.current_video?.id) {
				stopVideoLoading();
			}
		}
	},
	queue_history_update: ({ queue, history }) => {
		queueData.value = queue;
		historyData.value = history;

		if (!queue?.current_video?.id) {
			stopVideoLoading();
		}
	},
};

for (const [event, handler] of Object.entries(socketHandlers)) socket.on(event, handler);

const selectVideoDialog = ref(null);

const openSelectVideoDialog = () => {
	selectVideoDialog.value.open();
};

const selectVideo = video => {
	addNewVideoToQueue(video);
};

const selectedPlaylist = ref(false);
const selectPlaylistDialog = ref(null);
const confirmAddPlaylistDialog = ref(false);

const openSelectPlaylistDialog = () => {
	selectPlaylistDialog.value.open();
};

const selectPlaylist = playlist => {
	selectedPlaylist.value = playlist;
	confirmAddPlaylistDialog.value = true;
};

const confirmPlaylist = () => {
	addNewPlaylistToQueue();
};

const selectedPlaylistLength = computed(() => {
	return formatClock(selectedPlaylist.value?.playlistLength || 0);
});

const addRandomVideosDialog = ref(null);

const openAddRandomVideosDialog = () => {
	addRandomVideosDialog.value.open();
};

const addRandomVideos = async amount => {
	try {
		await ky
			.put('queue/random', {
				json: {
					amount,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = `Successfully added ${amount} random videos.`;
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const draggedItem = ref(null);
const draggedItemIndex = ref(null);
const dragOverIndex = ref(null);

const onDragStart = (event, item, index) => {
	draggedItem.value = item;
	draggedItemIndex.value = index;
};

const onDragEnter = (item, index) => {
	if (index !== draggedItemIndex.value) {
		dragOverIndex.value = index;
	}
};

const onDragEnd = () => {
	draggedItem.value = null;
	draggedItemIndex.value = null;
	dragOverIndex.value = null;
};

const onDrop = (event, targetItem, targetIndex) => {
	const sourceIndex = draggedItemIndex.value;

	if (sourceIndex === null || sourceIndex === targetIndex) {
		onDragEnd();
		return;
	}

	moveVideoInQueue(sourceIndex, targetIndex);
	onDragEnd();
};

const moveVideoInQueue = async (oldIndex, newIndex) => {
	try {
		await ky
			.post('queue', {
				json: {
					index: oldIndex,
					newIndex,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = `Moved video from position ${oldIndex + 1} to ${newIndex + 1}.`;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	}
};

const editQueuePositionDialog = ref(false);
const editQueuePositionIndex = ref(false);
const editQueuePositionInput = ref('');

const openEditQueuePositionDialog = index => {
	editQueuePositionInput.value = '';
	editQueuePositionIndex.value = index;
	editQueuePositionDialog.value = true;
};

const editQueuePosition = async () => {
	try {
		await ky
			.post('queue', {
				json: {
					index: editQueuePositionIndex.value,
					newIndex: editQueuePositionInput.value - 1,
				},
			})
			.json();

		editQueuePositionDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully edited queue.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const editQueuePositionStart = async index => {
	try {
		await ky
			.post('queue', {
				json: {
					index,
					newIndex: 'start',
				},
			})
			.json();

		editQueuePositionDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully moved the video to the beginning.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const editQueuePositionEnd = async index => {
	try {
		await ky
			.post('queue', {
				json: {
					index,
					newIndex: 'end',
				},
			})
			.json();

		editQueuePositionDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully moved the video to the end.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const deleteVideoFromQueue = async index => {
	try {
		await ky
			.delete(`queue/${index}`)
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully deleted video from queue.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const deleteDialog = ref(false);

const queueData = ref({
	current_video: {},
	items: [],
});
const historyData = ref({
	items: [],
});

const snackbar = ref(false);
const snackbarText = ref('');

onMounted(async () => {
	startVideoLoading();

	try {
		queueData.value = await ky.get('queue').json();
		historyData.value = await ky.get('history').json();

		const { progress, length, playerActive: active } = await asyncEmit('request_video_time');
		playerActive.value = Boolean(active);
		videoProgress.value = progress || 0;
		videoLength.value = queueData.value.current_video?.length || length || 0;

		sliderValue.value = videoProgress.value;
	} finally {
		stopVideoLoading();
	}
});

onBeforeUnmount(() => {
	stopVideoLoading();
	for (const [event, handler] of Object.entries(socketHandlers)) socket.off(event, handler);
});

const getQueueLength = computed(() => {
	return queueData.value.items.length;
});

const isQueueEmpty = computed(() => {
	return !getQueueLength.value;
});

const getHistoryLength = computed(() => {
	return historyData.value.items.length;
});

const isHistoryEmpty = computed(() => {
	return !getHistoryLength.value;
});

const addNewVideoToQueue = async video => {
	try {
		await ky
			.put('queue/video', {
				json: {
					videoId: video.id,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully added video.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const clearQueue = async () => {
	try {
		await ky
			.delete('queue')
			.json();

		deleteDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully cleared queue.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const historyActionsFor = item => [
	{ title: 'Queue Video', prependIcon: 'mdi-clock-outline', onClick: () => addToQueueFromHistory(item.id) },
	item.source_type !== 'local' && { title: 'Watch On YouTube', prependIcon: 'mdi-youtube', href: `https://youtu.be/${item.id}`, target: '_blank' },
];

const addToQueueFromHistory = async videoId => {
	try {
		await ky
			.put('queue/video', {
				json: {
					videoId,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully added video.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const addNewPlaylistToQueue = async () => {
	try {
		await ky
			.put('queue/playlist', {
				json: {
					playlistId: selectedPlaylist.value.id,
				},
			})
			.json();

		selectedPlaylist.value = false;
		confirmAddPlaylistDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully added playlist to queue.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};
</script>

<style scoped>
.dashboard-page {
	min-height: 560px;
	padding: 16px;
}

.dashboard {
	display: grid;
	flex: 1 1 0;
	grid-auto-columns: minmax(0, 1fr);
	grid-auto-flow: column;
	gap: 16px;
	min-height: 0;
}

@media (max-width: 599.98px) {
	.dashboard-page {
		min-height: 480px;
	}

	.queue-buttons {
		flex: 1 1 100%;
		gap: 4px !important;
		margin-bottom: 4px;
	}

	.queue-buttons .v-btn {
		flex: 1 1 auto;
		padding-inline: 6px;
		font-size: 0.75rem;
	}
}

.v-card-title span {
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	display: block;
}
</style>
