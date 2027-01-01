<template>
	<div class="page">
		<div class="page-toolbar">
			<h1>Playlists</h1>
			<v-btn
				color="primary"
				variant="flat"
				prepend-icon="mdi-plus"
				@click="openPlaylistDialog"
			>
				Create<span class="hide-on-phone">&nbsp;playlist</span>
			</v-btn>
			<v-btn
				color="youtube"
				variant="flat"
				prepend-icon="mdi-youtube"
				@click="openImportPlaylistDialog"
			>
				Import<span class="hide-on-phone">&nbsp;playlist</span>
			</v-btn>
			<v-text-field
				v-model="playlistSearch"
				label="Search playlists"
				append-inner-icon="mdi-magnify"
				hide-details
				density="compact"
				max-width="320"
			/>
			<v-btn
				class="phone-only"
				:icon="showFilters ? 'mdi-filter-off' : 'mdi-filter'"
				:aria-label="showFilters ? 'Hide filters' : 'Show filters'"
				variant="text"
				size="small"
				@click="showFilters = !showFilters"
			/>
			<v-select
				v-model="sortBy"
				:class="{ 'hide-on-phone': !showFilters }"
				:items="sortOptions"
				item-title="title"
				item-value="value"
				label="Sort by"
				hide-details
				density="compact"
				max-width="200"
			/>
			<v-btn
				icon
				variant="text"
				:class="{ 'hide-on-phone': !showFilters }"
				:aria-label="sortDesc ? 'Descending' : 'Ascending'"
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
					aria-label="Grid View"
				>
					<v-icon>mdi-view-grid</v-icon>
				</v-btn>
				<v-btn
					value="list"
					icon="mdi-view-list"
					aria-label="List View"
				>
					<v-icon>mdi-view-list</v-icon>
				</v-btn>
			</v-btn-toggle>
			<v-pagination
				v-if="viewMode === 'grid'"
				v-model="page"
				:length="pageCount"
				:total-visible="5"
				density="compact"
			/>
		</div>

		<p
			v-if="!sortedPlaylists.length"
			class="pa-8 text-center text-medium-emphasis"
		>
			No playlists found.
		</p>

		<div
			v-else-if="viewMode === 'grid'"
			ref="area"
			class="page-area ma-4"
		>
			<div
				class="card-grid"
				:style="gridStyle"
			>
				<v-hover
					v-for="item in pageItems"
					:key="item.randomPlaylist ? 'random-playlist' : item.id"
					v-slot="{ isHovering, props }"
				>
					<!-- The buttons on the picture also show for the keyboard -->
					<v-card
						v-bind="props"
						:class="{ 'random-playlist': item.randomPlaylist }"
						@focusin="props.onMouseenter"
						@focusout="props.onMouseleave"
					>
						<div
							class="position-relative"
							tabindex="0"
							role="group"
							:aria-label="item.title"
							@click="isTouch && openPlaylist(item)"
						>
							<v-img
								:src="item.thumbnail_url"
								:lazy-src="placeholderImage"
								cover
								:aspect-ratio="16 / 9"
							/>
							<v-overlay
								:model-value="!isTouch && isHovering"
								contained
								class="align-center justify-center"
								scrim="#000000"
							>
								<div class="d-flex ga-1">
									<v-btn
										v-if="!item.randomPlaylist"
										icon="mdi-playlist-play"
										size="small"
										color="primary"
										variant="flat"
										:disabled="!item.videoCount"
										aria-label="Queue Playlist"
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
										icon="mdi-pencil-outline"
										size="small"
										color="raised"
										variant="flat"
										:to="{
											name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view',
											params: { id: item?.id },
										}"
										aria-label="Edit Playlist"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Edit Playlist
										</v-tooltip>
										<v-icon />
									</v-btn>

									<v-btn
										v-if="!item.randomPlaylist"
										icon="mdi-delete-outline"
										size="small"
										color="raised"
										variant="flat"
										aria-label="Delete Playlist"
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
								</div>
							</v-overlay>
						</div>
						<div
							class="card-info"
							:style="infoStyle"
						>
							<div
								class="card-title clamp-2"
								:title="item.title"
							>
								<v-icon
									v-if="item.randomPlaylist"
									icon="mdi-shuffle-variant"
									size="18"
								/>
								{{ item.title }}
							</div>
							<div class="clamp-1">
								{{ countVideos(item.videoCount) }} · {{ getPlaylistLengthFormatted(item.playlistLength) }}
							</div>
							<div v-if="item.randomPlaylist">
								Random videos come from here
							</div>
						</div>
						<div
							v-if="isTouch"
							class="card-actions"
						>
							<v-btn
								v-if="item.randomPlaylist"
								variant="tonal"
								prepend-icon="mdi-pencil-outline"
								@click="openPlaylist(item)"
							>
								Edit
							</v-btn>
							<template v-else>
								<v-btn
									variant="tonal"
									prepend-icon="mdi-playlist-play"
									:disabled="!item.videoCount"
									@click="openQueuePlaylistDialog(item)"
								>
									Queue
								</v-btn>
								<ItemMenu v-bind="sheetFor(item)" />
							</template>
						</div>
					</v-card>
				</v-hover>
			</div>
		</div>

		<v-card
			v-else
			class="page-area ma-4"
			flat
		>
			<v-virtual-scroll
				:items="sortedPlaylists"
				height="100%"
				item-height="90"
			>
				<template #default="{ item }">
					<v-list-item
						class="py-2"
						:class="{ 'random-playlist': item.randomPlaylist }"
						link
						@click="isTouch && openPlaylist(item)"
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

						<v-list-item-title>
							<v-icon
								v-if="item.randomPlaylist"
								icon="mdi-shuffle-variant"
								size="18"
							/>
							{{ item.title }}
						</v-list-item-title>

						<v-list-item-subtitle class="mt-1">
							{{ countVideos(item.videoCount) }} ·
							{{ getPlaylistLengthFormatted(item.playlistLength) }}
							<template v-if="item.randomPlaylist">
								· Random videos come from here
							</template>
						</v-list-item-subtitle>

						<template #append>
							<ItemMenu
								class="phone-only"
								v-bind="sheetFor(item)"
							/>
							<div
								class="hide-on-phone d-flex align-center"
								@click.stop
							>
								<v-btn
									v-if="!item.randomPlaylist"
									icon="mdi-playlist-play"
									variant="text"
									class="mr-1"
									:disabled="!item.videoCount"
									aria-label="Queue Playlist"
									@click="openQueuePlaylistDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Queue Playlist
									</v-tooltip>
									<v-icon>mdi-playlist-play</v-icon>
								</v-btn>

								<v-btn
									icon="mdi-pencil-outline"
									variant="text"
									class="mr-1"
									:to="{
										name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view',
										params: { id: item?.id },
									}"
									aria-label="Edit Playlist"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Edit Playlist
									</v-tooltip>
									<v-icon>mdi-pencil-outline</v-icon>
								</v-btn>

								<v-btn
									v-if="!item.randomPlaylist"
									icon="mdi-delete-outline"
									variant="text"
									aria-label="Delete Playlist"
									@click="openDeleteDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Delete Playlist
									</v-tooltip>
									<v-icon>mdi-delete-outline</v-icon>
								</v-btn>
							</div>
						</template>
					</v-list-item>
					<v-divider />
				</template>
			</v-virtual-scroll>
		</v-card>
	</div>

	<v-dialog
		v-model="createPlaylistDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				Create a new playlist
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
					variant="text"
					@click="createPlaylistDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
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
				Import a YouTube playlist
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
							hide-details
							:loading="isLoading"
						/>
					</v-row>

					<v-row>
						<v-col
							cols="12"
							sm="6"
							class="half"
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
							class="half"
						>
							<div class="facts">
								<div>
									<v-text-field
										v-model="selectedYTplaylist.title"
										label="Playlist Title"
										hide-details
									/>
								</div>
								<div>
									<v-text-field
										v-model="selectedYTplaylist.id"
										label="Playlist ID"
										readonly
										hide-details
									/>
								</div>
								<div>
									<v-text-field
										v-model="selectedYTplaylist.videoCount"
										label="Total Videos"
										readonly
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
							variant="tonal"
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
				</v-container>
				<small>Creates a playlist with the given name (or updates the existing playlist if this YouTube playlist was already imported). Adds new videos with the selected game and optionally adds them to the random playlist.</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="importPlaylistDialog = false"
				>
					Close
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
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
					variant="text"
					@click="deleteDialog = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="error"
					variant="flat"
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
import { useRouter } from 'vue-router';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { useCardGrid } from '@/cardGrid';
import ItemMenu from '@/components/ItemMenu.vue';
import SelectGameDialog from '@/composables/SelectGameDialog.vue';
import { formatClock } from '@/duration';
import ky, { getErrorMessage } from '@/ky';
import { useTouch } from '@/touch';
import { countVideos, debounce } from '@/utils';

const isTouch = useTouch();
const isLoading = ref(false);
const snackbar = ref(false);
const snackbarText = ref('');

// Always shown on larger windows
const showFilters = ref(false);
const viewMode = ref(localStorage.getItem('playlists_view_mode') || 'grid');

watch(viewMode, newValue => {
	localStorage.setItem('playlists_view_mode', newValue);
});

const sortBy = ref(localStorage.getItem('playlists_sort_by') || 'title');
const sortDesc = ref(localStorage.getItem('playlists_sort_desc') === 'true');

watch(sortBy, newValue => {
	localStorage.setItem('playlists_sort_by', newValue);
});

watch(sortDesc, newValue => {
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

watch(searchInput, newValue => {
	if (newValue === '') return;

	searchForYTplaylists();
});

const searchForYTplaylists = debounce(async () => {
	if (!searchInput.value) {
		selectedYTplaylist.value = false;
	} else {
		const searchTerm = searchInput.value;

		try {
			isLoading.value = true;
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
		} catch (error) {
			const message = await getErrorMessage(error);

			snackbar.value = true;
			snackbarText.value = message;
		} finally {
			isLoading.value = false;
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

const importPlaylistDialog = ref(false);

const queuePlaylistDialog = ref(false);
const queuePlaylistSelected = ref(false);

const openQueuePlaylistDialog = playlist => {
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
		isLoading.value = true;
		await ky
			.put('queue/playlist', {
				json: {
					playlistId: queuePlaylistSelected.value.id,
				},
			})
			.json();

		snackbar.value = true;
		snackbarText.value = 'Successfully queued playlist.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}

	queuePlaylistDialog.value = false;
};

const sortedPlaylists = computed(() => {
	const filtered = playlists.value.filter(playlist => {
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

const { area, page, pageCount, pageItems, gridStyle, infoStyle } = useCardGrid(sortedPlaylists, { min: 205, max: 340, ratio: 16 / 9, info: 74, phoneColumns: 2 });

watch([playlistSearch, sortBy, sortDesc], () => {
	page.value = 1;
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
		isLoading.value = true;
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
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const importPlaylist = async () => {
	try {
		isLoading.value = true;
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
		} else {
			snackbarText.value = 'Successfully imported playlist.';
		}
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const deleteDialog = ref(false);
const deletingPlaylist = ref({});
const forceDelete = ref(false);

const router = useRouter();
const openPlaylist = item => router.push({ name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view', params: { id: item.id } });
const sheetFor = item => ({
	title: item.title, info: `${countVideos(item.videoCount)} · ${getPlaylistLengthFormatted(item.playlistLength)}`,
	image: item.thumbnail_url ?? '', actions: actionsFor(item),
});

const actionsFor = item => [
	!item.randomPlaylist && { title: 'Queue Playlist', prependIcon: 'mdi-playlist-play', disabled: !item.videoCount, onClick: () => openQueuePlaylistDialog(item) },
	{
		title: 'Edit Playlist', prependIcon: 'mdi-pencil-outline',
		to: { name: item.randomPlaylist ? 'random-playlist-view' : 'playlist-view', params: { id: item.id } },
	},
	!item.randomPlaylist && { title: 'Delete Playlist', prependIcon: 'mdi-delete-outline', color: 'error', onClick: () => openDeleteDialog(item) },
];

const openDeleteDialog = playlist => {
	deletingPlaylist.value = playlist;
	forceDelete.value = false;
	deleteDialog.value = true;
};

const deletePlaylistConfirmed = async () => {
	try {
		isLoading.value = true;
		await ky.post(`playlists/id/${deletingPlaylist.value.id}/delete`, {
			json: {
				force: forceDelete.value,
			},
		}).json();

		await fetchPlaylists();

		deleteDialog.value = false;
		snackbar.value = true;
		snackbarText.value = 'Successfully deleted playlist.';
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};
</script>
