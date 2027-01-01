<template>
	<v-container v-if="loadError">
		<v-alert
			type="error"
			variant="tonal"
			title="This playlist can't be shown"
			:text="loadError"
		>
			<template #append>
				<v-btn
					variant="tonal"
					:to="{ name: 'playlists' }"
				>
					All playlists
				</v-btn>
			</template>
		</v-alert>
	</v-container>
	<v-container
		v-else
		class="page"
	>
		<v-card class="w-100 flex-1-1-0 overflow-hidden">
			<div class="d-flex flex-column h-100">
				<v-card-text>
					<div class="playlist-header">
						<v-img
							:src="playlistData.thumbnail_url || placeholderImage"
							cover
							:aspect-ratio="16 / 9"
						/>

						<div class="playlist-title">
							<div class="d-flex align-center">
								<h1 class="clamp-2">
									{{ playlistData.title }}
								</h1>
								<v-btn
									icon="mdi-pencil"
									variant="text"
									size="small"
									color="grey"
									aria-label="Rename Playlist"
									@click="openRenameDialog"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Rename Playlist
									</v-tooltip>
									<v-icon>mdi-pencil</v-icon>
								</v-btn>
							</div>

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
								Add video<span class="hide-on-phone">&nbsp;to Playlist</span>
							</v-btn>

							<v-btn
								variant="tonal"
								prepend-icon="mdi-playlist-play"
								@click="queuePlaylistDialog = true"
							>
								Queue<span class="hide-on-phone">&nbsp;Playlist</span>
							</v-btn>

							<v-btn
								variant="text"
								prepend-icon="mdi-delete-outline"
								@click="deleteDialog = true"
							>
								Delete<span class="hide-on-phone">&nbsp;Playlist</span>
							</v-btn>
						</div>
					</div>
				</v-card-text>

				<v-card-text
					id="virtualScrollOuter"
					style="position: relative; height:100%;"
					class="pa-0"
				>
					<v-virtual-scroll
						style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
						:items="shownVideos"
						item-height="100"
					>
						<template #default="{ item, index }">
							<v-list-item
								link
								v-bind="isTouch ? {} : dragRow(item.from, index)"
							>
								<v-list-item-title>
									{{ playlistData.videoInfo[item.id].title }}
								</v-list-item-title>

								<v-list-item-subtitle>
									{{ getGameByVideoID(item.id)?.title }} · {{ getVideoLength(item.id) }}
								</v-list-item-subtitle>

								<template #prepend>
									<v-icon
										v-if="!isTouch"
										class="mr-4"
										color="grey-darken-1"
									>
										mdi-drag-horizontal-variant
									</v-icon>

									<div
										class="mr-2 text-center"
										style="min-width: 30px;"
									>
										<span class="text-center font-weight-bold">
											{{ item.index }}
										</span>
									</div>

									<v-btn
										icon="mdi-swap-vertical"
										size="small"
										variant="text"
										class="hide-on-phone ml-2 mr-5"
										aria-label="Edit Position Manually"
										@click="openEditPositionDialog(item.index)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Edit Position Manually
										</v-tooltip>
										<v-icon />
									</v-btn>

									<v-img
										:src="playlistData?.videoInfo[item.id]?.thumbnail_url || placeholderImage"
										:lazy-src="placeholderImage"
										cover
										width="140"
										:aspect-ratio="16 / 9"
										class="mr-4 rounded"
									/>

									<v-btn
										v-if="item.source_type !== 'local'"
										icon="mdi-youtube"
										size="small"
										variant="text"
										class="hide-on-phone mr-3"
										:href="'https://youtu.be/' + item.id"
										target="_blank"
										aria-label="Watch on YouTube"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Watch on YouTube
										</v-tooltip>
										<v-icon />
									</v-btn>
								</template>

								<template #append>
									<MoveButtons
										v-if="isTouch"
										:is-first="item.index === 1"
										:is-last="item.index === videos.length"
										@up="stepVideo(item.index, -1)"
										@down="stepVideo(item.index, 1)"
									/>
									<ItemMenu
										class="phone-only"
										:actions="actionsFor(item)"
										:title="playlistData.videoInfo[item.id].title"
										:info="`${getGameByVideoID(item.id)?.title} · ${getVideoLength(item.id)}`"
										:image="playlistData.videoInfo[item.id].thumbnail_url"
									/>
									<div class="hide-on-phone d-flex align-center">
										<v-btn
											icon="mdi-playlist-play"
											size="small"
											variant="text"
											class="mr-2"
											aria-label="Queue Video"
											@click="queueVideo(item.id)"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												Queue Video
											</v-tooltip>
											<v-icon>mdi-playlist-play</v-icon>
										</v-btn>

										<v-btn
											icon="mdi-pencil-outline"
											size="small"
											variant="text"
											class="mr-2"
											aria-label="Edit Video Details"
											@click="openEditVideoDialog(item)"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												Edit Video Details
											</v-tooltip>
											<v-icon>mdi-pencil-outline</v-icon>
										</v-btn>

										<v-btn
											icon="mdi-delete-outline"
											size="small"
											variant="text"
											class="mr-2"
											aria-label="Remove Video From Playlist"
											@click="removeVideoFromPlaylist(item.index)"
										>
											<v-tooltip
												activator="parent"
												location="top"
												:eager="false"
											>
												Remove Video From Playlist
											</v-tooltip>
											<v-icon>mdi-delete-outline</v-icon>
										</v-btn>
									</div>
								</template>
							</v-list-item>
							<v-divider />
						</template>
					</v-virtual-scroll>
				</v-card-text>
			</div>
		</v-card>
	</v-container>

	<v-dialog
		v-model="deleteDialog"
		width="auto"
	>
		<v-card flat>
			<v-card-title> Delete the playlist </v-card-title>
			<v-card-text> Do you really want to delete the playlist? </v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="deleteDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="error"
					variant="flat"
					:loading="isLoading"
					@click="deletePlaylist"
				>
					Delete
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="renameDialog"
		max-width="500"
	>
		<v-card>
			<v-card-title>Rename Playlist</v-card-title>
			<v-card-text>
				<v-text-field
					v-model="renamePlaylistInput"
					label="New Name"
					hide-details
					autofocus
					@keyup.enter="renamePlaylist"
				/>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="renameDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="!renamePlaylistInput.trim()"
					:loading="isLoading"
					@click="renamePlaylist"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="queuePlaylistDialog"
		width="auto"
	>
		<v-card>
			<v-card-title>Queue Playlist</v-card-title>
			<v-card-text> Do you really want to queue this playlist? </v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="queuePlaylistDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:loading="isLoading"
					@click="queuePlaylist"
				>
					Queue
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="addVideoDialog"
		width="800"
	>
		<v-card flat>
			<v-card-title> Adds a video to the playlist </v-card-title>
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
					:disabled="!selectedVideo"
					:loading="isLoading"
					@click="addNewVideoToPlaylist"
				>
					Add
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="editVideoDialog"
		width="500px"
	>
		<v-card>
			<v-card-title class="headline">
				Edit Video
			</v-card-title>
			<v-card-text>
				<v-row class="mb-0">
					<v-text-field
						v-model="editingVideo.title"
						label="New Title"
						hide-details
					/>
				</v-row>

				<v-row class="mt-4">
					<v-text-field
						v-model="editingVideo.recorded_at"
						type="date"
						max="9999-12-31"
						label="Original date"
						:hint="`When this was recorded or broadcast.${editingVideo.source_type === 'local' ? '' : ' Empty uses the date from YouTube.'}`"
						persistent-hint
						clearable
					/>
				</v-row>

				<v-row class="mt-4">
					<v-file-input
						v-model="thumbnailFile"
						accept="image/*"
						label="Upload Custom Thumbnail"
						prepend-icon="mdi-camera"
						hide-details
						show-size
					/>
				</v-row>

				<v-row class="mb-0 mt-6">
					<v-btn
						variant="tonal"
						prepend-icon="mdi-magnify"
						@click="openSelectGameDialog"
					>
						Select Game
					</v-btn>
				</v-row>
				<v-row class="ml-0">
					<v-col
						cols="12"
						sm="4"
						class="game-cover"
					>
						<v-img
							:src="getGameThumbnailURL()"
							cover
							:aspect-ratio="5 / 7"
							width="auto"
						/>
					</v-col>
					<v-col
						cols="12"
						sm="8"
						class="game-text"
					>
						<div class="facts">
							<div>
								<p>
									<strong>Game Title</strong>
								</p>
								<p>
									{{ getGameTitle() }}
								</p>
							</div>
							<div>
								<p>
									<strong>Twitch ID</strong>
								</p>
								<p>
									{{ getGameID() }}
								</p>
							</div>
						</div>
					</v-col>
				</v-row>
			</v-card-text>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="editVideoDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="!canSaveEdit"
					:loading="isLoading"
					@click="editVideo(editingVideo.id)"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<SelectVideoDialog
		ref="selectVideoDialog"
		@select-video="selectVideo"
		@select-videos="addVideosDirectly"
	/>

	<SelectGameDialog
		ref="selectGameDialog"
		@select-game="selectGame"
	/>

	<v-dialog
		v-model="editPositionDialog"
		max-width="500"
	>
		<v-card>
			<v-card-title class="headline">
				Edit Position
			</v-card-title>
			<v-card-text>
				<v-text-field
					v-model.number="editPositionInput"
					label="New Position"
					hide-details
				/>
			</v-card-text>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="editPositionDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:loading="isLoading"
					@click="editPos"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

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
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import ItemMenu from '@/components/ItemMenu.vue';
import MoveButtons from '@/components/MoveButtons.vue';
import SelectGameDialog from '@/composables/SelectGameDialog.vue';
import SelectVideoDialog from '@/composables/SelectVideoDialog.vue';
import { formatClock, formatLong } from '@/duration';
import ky, { getErrorMessage } from '@/ky';
import { useRowDrag } from '@/rowDrag';
import { useTouch } from '@/touch';

const isTouch = useTouch();
const isLoading = ref(false);

const moveVideo = async (oldIndex, newIndex) => {
	try {
		isLoading.value = true;

		await ky
			.post(`playlists/id/${id}/video`, {
				json: {
					index: oldIndex,
					newIndex,
				},
			})
			.json();

		playlistData.value = await ky.get(`playlists/id/${id}`).json();

		snackbar.value = true;
		snackbarText.value = `Moved video from position ${oldIndex} to ${newIndex}.`;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

// A second tap before the new order has arrived would move the wrong video
let isStepping = false;
const stepVideo = async (index, step) => {
	if (isStepping) return;
	isStepping = true;
	await moveVideo(index, index + step);
	isStepping = false;
};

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

const editVideoDialog = ref(false);
const editingVideo = ref({});
const originalEditingVideo = ref({});
const thumbnailFile = ref(null);
const selectGameDialog = ref(null);
const selectedGame = ref(null);
const defaultGame = ref(null);

const getGameThumbnailURL = () => selectedGame.value?.thumbnail_url || placeholderImage;
const getGameTitle = () => selectedGame.value?.title || 'N/A';
const getGameID = () => selectedGame.value?.id || 'N/A';

// A cleared date field is null or empty
const recordedAt = computed(() => editingVideo.value.recorded_at || null);
const hasNewDetails = computed(() => editingVideo.value.title !== originalEditingVideo.value.title ||
	selectedGame.value?.id !== originalEditingVideo.value.gameId ||
	recordedAt.value !== (originalEditingVideo.value.recorded_at ?? null));

const canSaveEdit = computed(() => {
	if (!editingVideo.value || !originalEditingVideo.value) return false;
	if (thumbnailFile.value) return true;
	return hasNewDetails.value;
});

watch(editVideoDialog, newValue => {
	if (!newValue && defaultGame.value) {
		selectedGame.value = defaultGame.value;
	}
});

const openSelectGameDialog = () => selectGameDialog.value.open();
const selectGame = game => selectedGame.value = game;

const openEditVideoDialog = async item => {
	const videoId = item.id;
	const videoInfo = playlistData.value.videoInfo[videoId];

	if (!videoInfo) return;

	editingVideo.value = { ...videoInfo };
	originalEditingVideo.value = { ...videoInfo };
	thumbnailFile.value = null;

	try {
		let game = playlistData.value.gameInfo[videoInfo.gameId];
		if (!game) {
			game = await ky.get(`games/id/${videoInfo.gameId}`).json();
		}
		selectedGame.value = game;
	} catch {
		selectedGame.value = defaultGame.value;
	}
	editVideoDialog.value = true;
};

const editVideo = async videoId => {
	if (!canSaveEdit.value) return;
	try {
		isLoading.value = true;

		if (hasNewDetails.value) {
			await ky.post(`videos/id/${videoId}`, {
				json: {
					title: editingVideo.value.title,
					gameId: selectedGame.value?.id,
					recorded_at: recordedAt.value,
				},
			}).json();
		}

		if (thumbnailFile.value) {
			const formData = new FormData();
			const file = Array.isArray(thumbnailFile.value) ? thumbnailFile.value[0] : thumbnailFile.value;
			formData.append('thumbnail', file);

			await ky.post(`videos/id/${videoId}/thumbnail`, {
				body: formData,
			});
		}

		playlistData.value = await ky.get(`playlists/id/${id}`).json();

		editVideoDialog.value = false;
		snackbar.value = true;
		snackbarText.value = 'Successfully edited video.';

	} catch (error) {
		let msg = error.message;
		try { msg = await error.response.text(); } catch { /* keep error.message */ }
		snackbar.value = true;
		snackbarText.value = `Error editing video: ${msg}`;
	} finally {
		isLoading.value = false;
	}
};

const renameDialog = ref(false);
const renamePlaylistInput = ref('');

const actionsFor = item => [
	{ title: 'Queue Video', prependIcon: 'mdi-playlist-play', onClick: () => queueVideo(item.id) },
	{ title: 'Edit Position', prependIcon: 'mdi-swap-vertical', onClick: () => openEditPositionDialog(item.index) },
	{ title: 'Edit Video Details', prependIcon: 'mdi-pencil-outline', onClick: () => openEditVideoDialog(item) },
	item.source_type !== 'local' && { title: 'Watch on YouTube', prependIcon: 'mdi-youtube', href: `https://youtu.be/${item.id}`, target: '_blank' },
	{ title: 'Remove From Playlist', prependIcon: 'mdi-delete-outline', color: 'error', onClick: () => removeVideoFromPlaylist(item.index) },
];

const openRenameDialog = () => {
	renamePlaylistInput.value = playlistData.value.title;
	renameDialog.value = true;
};

const renamePlaylist = async () => {
	const title = renamePlaylistInput.value.trim();
	if (!title) return;
	if (title === playlistData.value.title) {
		renameDialog.value = false;
		return;
	}

	try {
		isLoading.value = true;
		await ky.post(`playlists/id/${id}`, {
			json: {
				title,
			},
		}).json();

		playlistData.value.title = title;

		snackbar.value = true;
		snackbarText.value = 'Playlist renamed successfully.';
		renameDialog.value = false;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const addVideoDialog = ref(false);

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

const addVideosDirectly = async videos => {
	if (!videos || videos.length === 0) return;

	try {
		isLoading.value = true;

		const videoIds = videos.map(v => v.id);

		await ky
			.put(`playlists/id/${id}/video`, {
				json: {
					videoId: videoIds,
				},
			})
			.json();

		playlistData.value = await ky.get(`playlists/id/${id}`).json();
		addVideoDialog.value = false;

		snackbar.value = true;
		snackbarText.value = `Successfully added ${videos.length} videos to playlist.`;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const route = useRoute();
const router = useRouter();
const id = route.params.id;

const videos = computed(() => {
	return playlistData.value?.videos || [];
});

const editPositionDialog = ref(false);
const editPositionIndex = ref(false);
const editPositionInput = ref('');

const openEditPositionDialog = index => {
	editPositionInput.value = '';
	editPositionIndex.value = index;
	editPositionDialog.value = true;
};

const deleteDialog = ref(false);
const playlistData = ref({});
const loadError = ref('');

const { rows, dragRow } = useRowDrag(videos, (from, to) => moveVideo(from + 1, to + 1));
// Numbered the way they would be after letting go
const shownVideos = computed(() => rows.value.map(({ item, from }, i) => ({ ...item, from, index: i + 1, source_type: playlistData.value.videoInfo[item.id].source_type })));

const snackbar = ref(false);
const snackbarText = ref('');

const queuePlaylistDialog = ref(false);

const queuePlaylist = async () => {
	try {
		isLoading.value = true;
		await ky
			.put('queue/playlist', {
				json: {
					playlistId: id,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully queued playlist.';
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
		queuePlaylistDialog.value = false;
	}
};

const queueVideo = async videoId => {
	try {
		isLoading.value = true;

		await ky.put('queue/video', { json: { videoId } }).json();

		snackbar.value = true;
		snackbarText.value = 'Successfully queued video.';
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const addNewVideoToPlaylist = async () => {
	const videoData = {
		id: selectedVideo.value.id,
		title: selectedVideo.value.title,
	};

	try {
		isLoading.value = true;
		await ky
			.put(`playlists/id/${id}/video`, {
				json: {
					videoId: videoData.id,
				},
			})
			.json();

		playlistData.value = await ky.get(`playlists/id/${id}`).json();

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
	try {
		playlistData.value = await ky.get(`playlists/id/${id}`).json();
	} catch (error) {
		loadError.value = await getErrorMessage(error);
		return;
	}
	try {
		defaultGame.value = await ky.get('games/id/499973').json();
	} catch { /* keep default game unset */ }
});

const deletePlaylist = async () => {
	try {
		isLoading.value = true;
		await ky.post(`playlists/id/${id}/delete`, {
			json: {
				force: playlistData.value.videos.length > 0,
			},
		}).json();

		router.push({
			name: 'playlists',
		});
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const removeVideoFromPlaylist = async index => {
	// A second click before the new order has arrived would remove the wrong video
	if (isLoading.value) return;

	try {
		isLoading.value = true;
		await ky
			.post(`playlists/id/${id}/video/delete`, {
				json: {
					index,
				},
			})
			.json();

		playlistData.value = await ky.get(`playlists/id/${id}`).json();

		snackbar.value = true;
		snackbarText.value = 'Successfully deleted video from playlist.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const editPos = async () => {
	moveVideo(editPositionIndex.value, editPositionInput.value);
	editPositionDialog.value = false;
};
</script>
