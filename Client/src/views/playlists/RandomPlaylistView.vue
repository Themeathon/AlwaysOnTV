<template>
	<v-container class="page">
		<v-card
			class="w-100 flex-1-1-0 overflow-hidden"
		>
			<div class="d-flex flex-column h-100">
				<v-card-text>
					<div class="playlist-header">
						<v-img
							:src="playlistData.thumbnail_url || placeholderImage"
							cover
							:aspect-ratio="16 / 9"
						/>

						<div class="playlist-title">
							<h1>Random Playlist</h1>
							<p>
								<strong>Estimated length:</strong> {{ queueLength }}
							</p>
						</div>

						<div class="playlist-buttons">
							<v-btn
								color="primary"
								variant="flat"
								prepend-icon="mdi-plus"
								@click="openAddVideoDialog"
							>
								Add Video To Playlist
							</v-btn>
						</div>
					</div>
				</v-card-text>

				<v-card-text
					style="position: relative; height:100%;"
				>
					<v-virtual-scroll
						style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
						:items="playlistData.videos"
						item-height="100"
					>
						<template #default="{ item }">
							<v-list-item
								link
							>
								<v-list-item-title>
									{{ playlistData.videoInfo[item.id].title }}
								</v-list-item-title>

								<v-list-item-subtitle>
									{{ getGameByVideoID(item.id)?.title }} · {{ getVideoLength(item.id) }}
								</v-list-item-subtitle>

								<template #prepend>
									<v-img
										:src="playlistData?.videoInfo[item.id]?.thumbnail_url || placeholderImage"
										:lazy-src="placeholderImage"
										cover
										:aspect-ratio="16 / 9"
										width="125"
										class="mr-5 my-2"
									/>
									<v-btn
										v-if="playlistData.videoInfo[item.id].source_type !== 'local'"
										icon="mdi-youtube"
										size="small"
										variant="text"
										class="hide-on-phone mr-3"
										:href="'https://youtu.be/' + item.id"
										target="_blank"
										aria-label="Watch On YouTube"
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
									<v-btn
										icon="mdi-delete-outline"
										size="small"
										variant="text"
										class="hide-on-phone mr-5"
										aria-label="Remove Video From Playlist"
										@click="removeVideoFromPlaylist(item.id)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Remove Video From Playlist
										</v-tooltip>
										<v-icon />
									</v-btn>
								</template>
								<template #append>
									<ItemMenu
										class="phone-only"
										:actions="actionsFor(item)"
										:title="playlistData.videoInfo[item.id].title"
										:info="`${getGameByVideoID(item.id)?.title} · ${getVideoLength(item.id)}`"
										:image="playlistData.videoInfo[item.id].thumbnail_url"
									/>
								</template>
							</v-list-item>
						</template>
					</v-virtual-scroll>
				</v-card-text>
			</div>
		</v-card>
	</v-container>

	<!-- Add Video To Playlist -->
	<v-dialog
		v-model="addVideoDialog"
		width="800"
	>
		<v-card flat>
			<v-card-title>
				Adds a video to the playlist
			</v-card-title>
			<v-card-text>
				<v-container>
					<v-row>
						<v-btn
							variant="tonal"
							prepend-icon="mdi-magnify"
							@click="openSelectVideoDialog"
						>
							Select Video
						</v-btn>
					</v-row>

					<v-row>
						<v-col
							cols="12"
							sm="6"
							class="half"
						>
							<v-img
								:src="selectedVideo.thumbnail_url || placeholderImage"
								cover
								:aspect-ratio="16 / 9"
								width="auto"
							/>
						</v-col>
						<v-col
							cols="12"
							sm="6"
							class="half"
						>
							<div class="facts">
								<div>
									<v-text-field
										v-model="selectedVideo.title"
										label="Video"
										readonly
										hide-details
									/>
								</div>
								<div>
									<v-text-field
										v-model="selectedVideo.id"
										label="Video ID"
										readonly
										hide-details
									/>
								</div>
							</div>
						</v-col>
					</v-row>
				</v-container>
				<small>Adds a video to the playlist</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="addVideoDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="disableAddVideoToPlaylist"
					:loading="isLoading"
					@click="addNewVideoToPlaylist"
				>
					Add
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<!-- Select Video -->
	<SelectVideoDialog
		ref="selectVideoDialog"
		@select-video="selectVideo"
		@select-videos="addVideosDirectly"
	/>

	<!-- Snackbar -->
	<v-snackbar
		v-model="snackbar"
		timeout="3000"
	>
		{{ snackbarText }}

		<template #actions>
			<v-btn
				variant="text"
				@click="snackbar = false"
			>
				Close
			</v-btn>
		</template>
	</v-snackbar>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import ItemMenu from '@/components/ItemMenu.vue';
import SelectVideoDialog from '@/composables/SelectVideoDialog.vue';
import { formatClock, formatLong } from '@/duration';
import ky, { getErrorMessage } from '@/ky';

const queueLength = computed(() => {
	let total = 0;

	if (!playlistData.value?.videos?.length) {
		return '0 seconds';
	}

	for (const video of playlistData.value.videos) {
		total += getVideoLength(video.id, false);
	}

	return formatLong(total);
});

const getGameByVideoID = videoId => {
	const videoInfo = playlistData.value.videoInfo[videoId];

	return playlistData.value.gameInfo[videoInfo.gameId];
};

const getVideoLength = (videoId, asString = true) => {
	const videoInfo = playlistData.value.videoInfo[videoId];

	return asString ? formatClock(videoInfo.length) : videoInfo.length;
};

const addVideoDialog = ref(false);
const isLoading = ref(false);

const actionsFor = item => [
	playlistData.value.videoInfo[item.id].source_type !== 'local' && { title: 'Watch on YouTube', prependIcon: 'mdi-youtube', href: `https://youtu.be/${item.id}`, target: '_blank' },
	{ title: 'Remove From Playlist', prependIcon: 'mdi-delete-outline', color: 'error', onClick: () => removeVideoFromPlaylist(item.id) },
];

const openAddVideoDialog = () => {
	addVideoDialog.value = true;
	openSelectVideoDialog();
};

const selectVideoDialog = ref(null);
const selectedVideo = ref(false);

const openSelectVideoDialog = () => {
	selectVideoDialog.value.open();
};

const selectVideo = video => {
	selectedVideo.value = video;
};

const playlistData = ref({});

const snackbar = ref(false);
const snackbarText = ref('');

const disableAddVideoToPlaylist = computed(() => {
	if (!selectedVideo.value) return false;

	const hasVideo = playlistData.value.videos.some(video =>
		video.id === selectedVideo.value.id,
	);

	return hasVideo;
});

const addNewVideoToPlaylist = async () => {
	const videoData = {
		id: selectedVideo.value.id,
		title: selectedVideo.value.title,
	};

	try {
		isLoading.value = true;
		await ky
			.put('random-playlist', {
				json: {
					videoIds: videoData.id,
				},
			})
			.json();

		playlistData.value = await ky.get('random-playlist').json();

		addVideoDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully added video to playlist.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

onMounted(async () => {
	playlistData.value = await ky.get('random-playlist').json();
});

const removeVideoFromPlaylist = async videoId => {
	if (isLoading.value) return;

	try {
		isLoading.value = true;
		await ky
			.post('random-playlist/delete', {
				json: {
					videoIds: videoId,
				},
			})
			.json();

		playlistData.value = await ky.get('random-playlist').json();

		snackbar.value = true;
		snackbarText.value = 'Successfully deleted video from random playlist.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const addVideosDirectly = async videos => {
	if (!videos || videos.length === 0) return;

	try {
		isLoading.value = true;

		const videoIds = videos.map(v => v.id);

		await ky
			.put('random-playlist', {
				json: {
					videoIds,
				},
			})
			.json();

		playlistData.value = await ky.get('random-playlist').json();

		addVideoDialog.value = false;

		snackbar.value = true;
		snackbarText.value = `Successfully added ${videos.length} videos to random playlist.`;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};
</script>
