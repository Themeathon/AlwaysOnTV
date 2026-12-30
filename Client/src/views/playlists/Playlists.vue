<template>
	<div class="d-flex flex-column h-100">

		<div class="pa-8 text-center">
			<v-btn
				color="primary"
				variant="outlined"
				class="mx-2"
				prepend-icon="mdi-plus"
				@click="openPlaylistDialog"
			>
				Create playlist
			</v-btn>

			<v-btn
				color="red"
				variant="outlined"
				class="mx-2"
				prepend-icon="mdi-youtube"
				@click="openImportPlaylistDialog"
			>
				Import playlist
			</v-btn>
		</div>

		<v-divider :thickness="3" />

		<v-container
			id="paginationContainer"
			fluid
		>
			<v-row
				justify="center"
				align="center"
			>
				<v-col
					cols="12"
					sm="6"
					md="4"
					lg="3"
					xl="2"
				>
					<v-text-field
						v-model="playlistSearch"
						label="Search playlists"
						append-inner-icon="mdi-magnify"
						variant="solo-filled"
						hide-details
						density="compact"
					/>
				</v-col>

				<v-col
					cols="12"
					sm="4"
					md="3"
					lg="2"
				>
					<v-select
						v-model="sortBy"
						:items="sortOptions"
						item-title="title"
						item-value="value"
						label="Sort by"
						variant="solo-filled"
						hide-details
						density="compact"
					/>
				</v-col>

				<v-col cols="auto">
					<v-btn
						icon
						variant="text"
						@click="sortDesc = !sortDesc"
					>
						<v-icon>{{ sortDesc ? 'mdi-sort-descending' : 'mdi-sort-ascending' }}</v-icon>
						<v-tooltip
							activator="parent"
							location="top"
						>
							{{ sortDesc ? 'Descending' : 'Ascending' }}
						</v-tooltip>
					</v-btn>
				</v-col>
				<v-col cols="auto">
					<v-btn-toggle
						v-model="viewMode"
						mandatory
						density="compact"
						color="primary"
						variant="outlined"
						divided
					>
						<v-btn
							value="grid"
							icon="mdi-view-grid"
						>
							<v-icon>mdi-view-grid</v-icon>
						</v-btn>
						<v-btn
							value="list"
							icon="mdi-view-list"
						>
							<v-icon>mdi-view-list</v-icon>
						</v-btn>
					</v-btn-toggle>
				</v-col>

				<v-col
					v-if="viewMode === 'grid'"
					cols="12"
					md="3"
				>
					<v-pagination
						v-model="page"
						:length="chunkedPlaylists.length"
						density="compact"
					/>
				</v-col>
			</v-row>
		</v-container>

		<div
			class="flex-grow-1 overflow-y-auto"
			style="min-height: 0;"
		>
			<v-container
				v-if="viewMode === 'grid'"
				fluid
			>
				<v-row class="mb-4">
					<v-col
						v-for="item in chunkedPlaylists[page - 1]"
						:key="item.randomPlaylist ? 'random-playlist' : item.id"
						cols="12"
						sm="12"
						md="6"
						lg="4"
						xl="3"
						xxl="2"
					>
						<v-hover v-slot="{ isHovering: hoveringCard, props: propsCard }">
							<v-card
								class="mt-4 mx-2 text-center h-100 d-flex flex-column"
								:elevation="hoveringCard ? 10 : 0"
								v-bind="propsCard"
							>
								<div>
									<v-hover v-slot="{ isHovering, props }">
										<v-card
											rounded="false"
											flat
										>
											<v-img
												:src="item.thumbnail_url"
												:lazy-src="placeholderImage"
												cover
												width="100%"
												:aspect-ratio="16 / 9"
												v-bind="props"
											/>

											<v-overlay
												:model-value="isHovering"
												contained
												class="align-center justify-center"
												scrim="#000000"
												v-bind="props"
											>
												<div class="d-flex flex-column h-100 align-center">
													<v-spacer />

													<v-row>
														<v-btn
															v-if="!item.randomPlaylist"
															class="mx-2"
															icon="mdi-clock-outline"
															size="large"
															color="orange-darken-4"
															variant="flat"
															:disabled="!item.videoCount"
															@click="openQueuePlaylistDialog(item)"
														>
															<v-tooltip
																activator="parent"
																location="top"
																:eager="false"
															>
																Queue Playlist
															</v-tooltip>
															<v-icon />
														</v-btn>

														<v-btn
															class="mx-2"
															icon="mdi-file-edit"
															size="large"
															color="green-darken-1"
															variant="flat"
															:to="{
																name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view',
																params: { id: item?.id },
															}"
														>
															<v-tooltip
																activator="parent"
																location="top"
																:eager="false"
																attach="#paginationContainer"
															>
																Edit Playlist
															</v-tooltip>
															<v-icon />
														</v-btn>

														<v-btn
															v-if="!item.randomPlaylist"
															class="mx-2"
															icon="mdi-trash-can"
															size="large"
															color="red-darken-1"
															variant="flat"
															@click="openDeleteDialog(item)"
														>
															<v-tooltip
																activator="parent"
																location="top"
																:eager="false"
															>
																Delete Playlist
															</v-tooltip>
															<v-icon />
														</v-btn>
													</v-row>

													<v-spacer />
												</div>
											</v-overlay>
										</v-card>
									</v-hover>
								</div>

								<v-card-title class="text-wrap">
									<span :title="item.title">{{ item.title }}</span>
								</v-card-title>

								<v-spacer />

								<v-card-subtitle class="mb-2">
									<p>
										<strong>Total Videos:</strong> {{ item.videoCount }}
									</p>

									<p>
										<strong>Estimated Length:</strong> {{ getPlaylistLengthFormatted(item.playlistLength) }}
									</p>
								</v-card-subtitle>
							</v-card>
						</v-hover>
					</v-col>
				</v-row>
			</v-container>

			<v-card
				v-if="viewMode === 'list'"
				class="mx-4 mb-4 h-100"
				flat
			>
				<v-virtual-scroll
					:items="sortedPlaylists"
					height="100%"
					item-height="90"
				>
					<template #default="{ item }">
						<v-list-item class="py-2"
							link
						>
							<template #prepend>
								<v-img
									:src="item.thumbnail_url || placeholderImage"
									:lazy-src="placeholderImage"
									cover
									width="140"
									:aspect-ratio="16/9"
									class="mr-4 rounded"
								/>
							</template>

							<v-list-item-title class="text-h6">
								{{ item.title }}
							</v-list-item-title>

							<v-list-item-subtitle class="mt-1">
								<strong>Videos:</strong> {{ item.videoCount }}
								<span class="mx-2">•</span>
								<strong>Length:</strong> {{ getPlaylistLengthFormatted(item.playlistLength) }}
							</v-list-item-subtitle>

							<template #append>
								<div class="d-flex align-center">
									<v-btn
										v-if="!item.randomPlaylist"
										icon="mdi-clock-outline"
										variant="text"
										color="orange-darken-4"
										class="mr-1"
										:disabled="!item.videoCount"
										@click="openQueuePlaylistDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
										>
											Queue Playlist
										</v-tooltip>
										<v-icon>mdi-clock-outline</v-icon>
									</v-btn>

									<v-btn
										icon="mdi-file-edit"
										variant="text"
										color="green-darken-1"
										class="mr-1"
										:to="{
											name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view',
											params: { id: item?.id },
										}"
									>
										<v-tooltip
											activator="parent"
											location="top"
										>
											Edit Playlist
										</v-tooltip>
										<v-icon>mdi-file-edit</v-icon>
									</v-btn>

									<v-btn
										v-if="!item.randomPlaylist"
										icon="mdi-trash-can"
										variant="text"
										color="red-darken-1"
										@click="openDeleteDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
										>
											Delete Playlist
										</v-tooltip>
										<v-icon>mdi-trash-can</v-icon>
									</v-btn>
								</div>
							</template>
						</v-list-item>
						<v-divider />
					</template>
				</v-virtual-scroll>
			</v-card>
		</div>
	</div>

	<v-dialog
		v-model="createPlaylistDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				<span class="text-h5">Create a new playlist</span>
			</v-card-title>
			<v-card-text>
				<v-container>
					<v-row>
						<v-col cols="12">
							<v-text-field
								v-model="newPlaylistName"
								label="Playlist name"
								placeholder="My awesome playlist"
								required
								counter
								variant="solo-filled"
								hide-details
							/>
						</v-col>
					</v-row>
				</v-container>
				<small>Only creates the base playlist</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="createPlaylistDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:loading="isLoading"
					@click="createPlaylist"
				>
					Add
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="importPlaylistDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				<span class="text-h5">Import a YouTube playlist</span>
			</v-card-title>
			<v-card-text>
				<v-container>
					<v-row>
						<v-text-field
							v-model="searchInput"
							append-inner-icon="mdi-magnify"
							label="YouTube Playlist URL / Playlist ID"
							placeholder="https://www.youtube.com/playlist?list=PLn705Am2h2mu31k50RreRmotREPDHqJoz"
							required
							variant="solo-filled"
							hide-details
							:loading="isLoading"
						/>
					</v-row>

					<v-row>
						<v-col
							cols="12"
							sm="6"
							class="pl-0"
						>
							<v-img
								:src="selectedYTplaylist.thumbnail_url || placeholderImage"
								cover
								:aspect-ratio="16 / 9"
								width="auto"
							/>
						</v-col>
						<v-col
							cols="12"
							sm="6"
							class="pr-0"
						>
							<div class="d-flex flex-column justify-space-around h-100">
								<div>
									<v-text-field
										v-model="selectedYTplaylist.title"
										label="Playlist Title"
										variant="solo-filled"
										hide-details
									/>
								</div>
								<div>
									<v-text-field
										v-model="selectedYTplaylist.id"
										label="Playlist ID"
										readonly
										variant="solo-filled"
										hide-details
									/>
								</div>
								<div>
									<v-text-field
										v-model="selectedYTplaylist.videoCount"
										label="Total Videos"
										readonly
										variant="solo-filled"
										hide-details
									/>
								</div>
							</div>
						</v-col>
					</v-row>

					<v-row>
						<v-checkbox
							v-model="addVideosToRandomPlaylist"
							label="Add Videos To Random Playlist"
						/>
					</v-row>

					<v-row>
						<v-btn
							color="green-darken-1"
							variant="text"
							prepend-icon="mdi-magnify"
							@click="openSelectGameDialog"
						>
							Select Game
						</v-btn>
					</v-row>

					<v-row>
						<v-col
							cols="12"
							sm="4"
							class="pl-0"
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
							class="pr-0"
						>
							<div class="d-flex flex-column justify-space-around h-100">
								<div class="text-center">
									<p class="text-h5">
										<strong>Game Title</strong>
									</p>
									<p class="text-h5">
										{{ getGameTitle() }}
									</p>
								</div>
								<div class="text-center">
									<p class="text-h5">
										<strong>Twitch ID</strong>
									</p>
									<p class="text-h5">
										{{ getGameID() }}
									</p>
								</div>
							</div>
						</v-col>
					</v-row>
				</v-container>
				<small>Creates a playlist with the given name (or updates the existing playlist if this YouTube playlist was already imported). Adds new videos with the selected game and optionally adds them to the random playlist.</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="importPlaylistDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:disabled="!canImportPlaylist"
					:loading="isLoading"
					@click="importPlaylist"
				>
					Add
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<SelectGameDialog
		ref="selectGameDialog"
		@select-game="selectGame"
	/>

	<v-dialog
		v-model="queuePlaylistDialog"
		width="auto"
	>
		<v-card>
			<v-card-title>Queue Playlist</v-card-title>
			<v-card-text>
				Do you really want to queue this playlist?
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="queuePlaylistDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:loading="isLoading"
					@click="queuePlaylist"
				>
					Queue
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="deleteDialog"
		width="auto"
	>
		<v-card>
			<v-card-title>Deleting Playlist</v-card-title>
			<v-card-text>
				Do you really want to delete the playlist "{{ deletingPlaylist.title }}"?
				<v-checkbox
					v-if="deletingPlaylist.videoCount > 0"
					v-model="forceDelete"
					label="Force delete (playlist contains videos)"
				/>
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
					@click="deletePlaylistConfirmed"
				>
					Delete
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
import _ from 'lodash';
import ky, { isLoading, getErrorMessage } from '@/ky';
import { onMounted, ref, computed, watch } from 'vue';
import { useDisplay } from 'vuetify';

import SelectGameDialog from '@/composables/SelectGameDialog.vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { formatClock } from '@/duration';

const snackbar = ref(false);
const snackbarText = ref('');

const viewMode = ref(localStorage.getItem('playlists_view_mode') || 'grid');

watch(viewMode, (newValue) => {
	localStorage.setItem('playlists_view_mode', newValue);
});

const sortBy = ref(localStorage.getItem('playlists_sort_by') || 'title');
const sortDesc = ref(localStorage.getItem('playlists_sort_desc') === 'true');

watch(sortBy, (newValue) => {
	localStorage.setItem('playlists_sort_by', newValue);
});

watch(sortDesc, (newValue) => {
	localStorage.setItem('playlists_sort_desc', newValue);
});

const sortOptions = [
	{ title: 'Title', value: 'title' },
	{ title: 'Video Count', value: 'videoCount' },
	{ title: 'Length', value: 'playlistLength' },
	{ title: 'ID', value: 'id' },
];

const getPlaylistLengthFormatted = length => {
	return formatClock(length);
};

const selectGameDialog = ref(null);
const selectedGame = ref(false);

const openSelectGameDialog = () => {
	selectGameDialog.value.open();
};

const selectGame = game => {
	selectedGame.value = game;
};

const getGameThumbnailURL = () => {
	return selectedGame.value?.thumbnail_url;
};

const getGameTitle = () => {
	return selectedGame.value?.title;
};

const getGameID = () => {
	return selectedGame.value?.id;
};

const searchInput = ref('');
const selectedYTplaylist = ref(false);
const addVideosToRandomPlaylist = ref(true);

watch(searchInput, (newValue) => {
	if (newValue === '') return;

	searchForYTplaylists();
});

const searchForYTplaylists = _.debounce(async () => {
	if (!searchInput.value) {
		selectedYTplaylist.value = false;
	} else {
		const searchTerm = searchInput.value;

		try {
			const data = await ky
				.post('youtube/get-playlist', {
					json: {
						playlistId: searchTerm,
					},
				})
				.json();

			if (!data) {
				console.error('No playlist found with that name');
				return;
			}

			selectedYTplaylist.value = data;
		}
		catch (error) {
			const message = await getErrorMessage(error);

			snackbar.value = true;
			snackbarText.value = message;
		}
	}
}, 500);

const canImportPlaylist = computed(() => {
	return selectedYTplaylist.value && selectedGame.value;
});

const createPlaylistDialog = ref(false);
const playlists = ref([]);
const newPlaylistName = ref('');

const playlistSearch = ref('');
const page = ref(1);

const importPlaylistDialog = ref(false);

const queuePlaylistDialog = ref(false);
const queuePlaylistSelected = ref(false);

const openQueuePlaylistDialog = (playlist) => {
	queuePlaylistSelected.value = playlist;
	queuePlaylistDialog.value = true;
};

const openImportPlaylistDialog = () => {
	importPlaylistDialog.value = true;
};

const openPlaylistDialog = () => {
	createPlaylistDialog.value = true;
};

const queuePlaylist = async () => {
	try {
		await ky
			.put('queue/playlist', {
				json: {
					playlistId: queuePlaylistSelected.value.id,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully queued playlist.';
	}
	catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}

	queuePlaylistDialog.value = false;
};

const { name } = useDisplay();

const sortedPlaylists = computed(() => {
	const filtered = _.filter(playlists.value, (playlist) => {
		if (!playlistSearch.value) return true;
		return playlist.title.toLowerCase().includes(playlistSearch.value.toLowerCase());
	});

	return filtered.sort((a, b) => {
		const field = sortBy.value;
		let valA = a[field];
		let valB = b[field];

		if (a.randomPlaylist) return -1;
		if (b.randomPlaylist) return 1;

		const modifier = sortDesc.value ? -1 : 1;

		valA = valA ?? '';
		valB = valB ?? '';

		if (typeof valA === 'string' && typeof valB === 'string') {
			return valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' }) * modifier;
		}

		if (valA < valB) return -1 * modifier;
		if (valA > valB) return 1 * modifier;
		return 0;
	});
});

const chunkedPlaylists = computed(() => {
	let chunk = 6;

	switch (name.value) {
		case 'xs': chunk = 2; break;
		case 'sm': chunk = 2; break;
		case 'md': chunk = 4; break;
		case 'lg': chunk = 6; break;
		case 'xl': chunk = 8; break;
		case 'xxl': chunk = 12; break;
		default: chunk = 12; break;
	}

	return _.chunk(sortedPlaylists.value, chunk);
});

watch([playlistSearch, sortBy, sortDesc], () => {
	page.value = 1;
});

watch(chunkedPlaylists, (newValue) => {
	if (page.value >= newValue.length)
		page.value = Math.max(1, newValue.length);
});

const fetchPlaylists = async () => {
	playlists.value = await ky.get('playlists').json();

	const randomPlaylist = await ky.get('random-playlist').json();

	randomPlaylist.title = 'Random Playlist';
	randomPlaylist.randomPlaylist = true;

	playlists.value.unshift(randomPlaylist);
};

onMounted(async () => {
	await fetchPlaylists();

	selectedGame.value = await ky.get('games/id/499973').json();
});

const createPlaylist = async () => {
	try {
		await ky
			.put('playlists', {
				json: {
					title: newPlaylistName.value,
				},
			})
			.json();

		await fetchPlaylists();

		createPlaylistDialog.value = false;
		newPlaylistName.value = '';

		snackbar.value = true;
		snackbarText.value = 'Successfully added playlist.';
	}
	catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const importPlaylist = async () => {
	try {
		const result = await ky
			.put('playlists', {
				json: {
					title: selectedYTplaylist.value.title,
					gameId: selectedGame.value.id,
					youTubePlaylistID: selectedYTplaylist.value.id,
					addNewToRandomPlaylist: addVideosToRandomPlaylist.value,
				},
			})
			.json();

		await fetchPlaylists();

		importPlaylistDialog.value = false;
		newPlaylistName.value = '';
		searchInput.value = '';
		selectedYTplaylist.value = false;

		snackbar.value = true;
		if (result?.updated) {
			snackbarText.value = result.addedVideosCount > 0
				? `Updated playlist: added ${result.addedVideosCount} new video${result.addedVideosCount === 1 ? '' : 's'}.`
				: 'Playlist is already up to date.';
		}
		else {
			snackbarText.value = 'Successfully imported playlist.';
		}
	}
	catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};

const deleteDialog = ref(false);
const deletingPlaylist = ref({});
const forceDelete = ref(false);

const openDeleteDialog = (playlist) => {
	deletingPlaylist.value = playlist;
	forceDelete.value = false;
	deleteDialog.value = true;
};

const deletePlaylistConfirmed = async () => {
	try {
		await ky.post(`playlists/id/${deletingPlaylist.value.id}/delete`, {
			json: {
				force: forceDelete.value,
			},
		}).json();

		await fetchPlaylists();

		deleteDialog.value = false;
		snackbar.value = true;
		snackbarText.value = 'Successfully deleted playlist.';
	}
	catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	}
};
</script>