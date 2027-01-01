<template>
	<div class="page">
		<div class="page-toolbar">
			<h1>Videos</h1>
			<v-btn
				color="youtube"
				variant="flat"
				prepend-icon="mdi-youtube"
				@click="openCreateVideoDialog"
			>
				<span class="hide-on-phone">Add&nbsp;</span>YouTube<span class="hide-on-phone">&nbsp;video</span>
			</v-btn>
			<v-btn
				variant="tonal"
				prepend-icon="mdi-folder-search"
				:loading="isScanning"
				@click="scanLocalVideos"
			>
				<span class="hide-on-phone">Add all&nbsp;</span>Local<span class="hide-on-phone">&nbsp;Videos</span>
			</v-btn>
			<v-btn
				variant="tonal"
				prepend-icon="mdi-checkbox-multiple-marked-outline"
				@click="toggleSelectionMode"
			>
				{{ selectionMode ? 'Stop' : 'Select' }}
			</v-btn>

			<v-btn
				v-if="selectionMode"
				variant="text"
				@click="toggleSelectAllVisible"
			>
				<v-icon start>
					{{ areAllVisibleSelected ? 'mdi-checkbox-multiple-blank-outline' : 'mdi-checkbox-multiple-marked' }}
				</v-icon>
				{{ areAllVisibleSelected ? 'Deselect All' : 'Select All' }}
			</v-btn>

			<v-btn
				v-if="selectionMode"
				color="primary"
				variant="flat"
				prepend-icon="mdi-playlist-plus"
				:disabled="selectedVideoIds.length === 0"
				@click="openAddToPlaylistDialog()"
			>
				Add ({{ selectedVideoIds.length }})
			</v-btn>

			<v-btn
				v-if="selectionMode"
				color="error"
				variant="tonal"
				prepend-icon="mdi-delete"
				:disabled="selectedVideoIds.length === 0"
				@click="openBulkDeleteDialog"
			>
				Delete ({{ selectedVideoIds.length }})
			</v-btn>

			<v-text-field
				v-model="videoSearch"
				label="Search"
				append-inner-icon="mdi-magnify"
				hide-details
				clearable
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
					<v-tooltip
						activator="parent"
						location="top"
					>
						Grid View
					</v-tooltip>
					<v-icon>mdi-view-grid</v-icon>
				</v-btn>
				<v-btn
					value="list"
					icon="mdi-view-list"
					aria-label="List View"
				>
					<v-tooltip
						activator="parent"
						location="top"
					>
						List View
					</v-tooltip>
					<v-icon>mdi-view-list</v-icon>
				</v-btn>
			</v-btn-toggle>
			<v-chip-group
				v-model="sourceFilter"
				:class="{ 'hide-on-phone': !showFilters }"
				mandatory
				filter
				selected-class="text-primary"
			>
				<v-chip
					value="all"
					size="small"
				>
					All
				</v-chip>
				<v-chip
					value="youtube"
					size="small"
				>
					YouTube
				</v-chip>
				<v-chip
					value="local"
					size="small"
				>
					Local
				</v-chip>
			</v-chip-group>
			<v-pagination
				v-if="viewMode === 'grid'"
				v-model="page"
				:length="pageCount"
				:total-visible="5"
				density="compact"
			/>
		</div>

		<p
			v-if="!sortedVideos.length"
			class="pa-8 text-center text-medium-emphasis"
		>
			No videos found.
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
					:key="item.id"
					v-slot="{ isHovering, props }"
				>
					<!-- The buttons on the picture also show for the keyboard -->
					<v-card
						v-bind="props"
						@focusin="props.onMouseenter"
						@focusout="props.onMouseleave"
					>
						<div
							class="position-relative"
							tabindex="0"
							:role="selectionMode ? 'checkbox' : 'group'"
							:aria-checked="selectionMode ? isVideoSelected(item.id) : undefined"
							:aria-label="item.title"
							@click="onVideoClick(item)"
							@keydown.enter.self="onVideoClick(item)"
							@keydown.space.self.prevent="onVideoClick(item)"
						>
							<v-img
								:src="item.thumbnail_url || placeholderImage"
								:lazy-src="placeholderImage"
								cover
								:aspect-ratio="16 / 9"
							/>
							<v-overlay
								:model-value="!isTouch && isHovering && !selectionMode"
								contained
								class="align-center justify-center"
								scrim="#000000"
							>
								<div class="d-flex ga-1">
									<v-btn
										icon="mdi-playlist-play"
										size="small"
										color="primary"
										variant="flat"
										:loading="isLoading"
										aria-label="Queue Video"
										@click.stop="queueVideo(item.id)"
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
									<v-btn
										icon="mdi-plus"
										size="small"
										color="raised"
										variant="flat"
										aria-label="Add To Playlist"
										@click.stop="openAddToPlaylistDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Add To Playlist
										</v-tooltip>
										<v-icon />
									</v-btn>
									<v-btn
										icon="mdi-pencil-outline"
										size="small"
										color="raised"
										variant="flat"
										aria-label="Edit Video"
										@click.stop="openEditVideoDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Edit Video
										</v-tooltip>
										<v-icon />
									</v-btn>
									<v-btn
										icon="mdi-delete-outline"
										size="small"
										color="raised"
										variant="flat"
										aria-label="Delete Video"
										@click.stop="openDeleteDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Delete Video
										</v-tooltip>
										<v-icon />
									</v-btn>
								</div>
							</v-overlay>
							<v-overlay
								:model-value="selectionMode"
								contained
								class="align-center justify-center"
								scrim="#00000088"
								:opacity="0.8"
								:z-index="1"
							>
								<v-icon
									:icon="isVideoSelected(item.id) ? 'mdi-check-circle' : 'mdi-checkbox-blank-circle-outline'"
									size="64"
									:color="isVideoSelected(item.id) ? 'primary' : 'white'"
								/>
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
								{{ item.title }}
							</div>
							<div class="d-flex align-center ga-1 text-medium-emphasis card-source">
								<v-icon
									:icon="item.source_type === 'local' ? 'mdi-folder-outline' : 'mdi-youtube'"
									size="16"
								/>
								<span class="clamp-1">
									<a
										v-if="item.source_type === 'youtube'"
										:href="`https://youtube.com/watch?v=${item.id}`"
										target="_blank"
									>
										{{ item.id }}
									</a>
									<a
										v-else-if="item.source_type === 'local'"
										:title="item.id"
									>
										{{ item.id }}
									</a>
									<span
										v-else
										:title="item.id"
									>
										{{ item.id.substring(0, 12) }}...
									</span>
								</span>
							</div>
							<div
								class="clamp-1"
								:title="item.gameTitle"
							>
								{{ item.gameTitle }} · {{ formatVideoLength(item.length) }}
							</div>
						</div>
						<div
							v-if="isTouch && !selectionMode"
							class="card-actions"
						>
							<v-btn
								variant="tonal"
								prepend-icon="mdi-playlist-play"
								@click="queueVideo(item.id)"
							>
								Queue
							</v-btn>
							<ItemMenu v-bind="sheetFor(item)" />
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
				:items="sortedVideos"
				height="100%"
				item-height="100"
			>
				<template #default="{ item }">
					<v-list-item
						class="py-2"
						@click="onVideoClick(item)"
					>
						<template #prepend>
							<div
								v-if="selectionMode"
								class="mr-4 d-flex align-center"
							>
								<v-checkbox-btn
									:model-value="isVideoSelected(item.id)"
									@click.stop="toggleVideoSelection(item.id)"
								/>
							</div>

							<v-img
								:src="item.thumbnail_url || placeholderImage"
								:lazy-src="placeholderImage"
								cover
								width="140"
								:aspect-ratio="16 / 9"
								class="mr-4 rounded"
							/>
						</template>

						<v-list-item-title>
							{{ item.title }}
						</v-list-item-title>

						<v-list-item-subtitle class="mt-1">
							{{ item.gameTitle }} · {{ formatVideoLength(item.length) }} · {{ item.source_type === 'local' ? 'Local file' : 'YouTube' }}
						</v-list-item-subtitle>

						<template #append>
							<ItemMenu
								class="phone-only"
								v-bind="sheetFor(item)"
							/>
							<div class="hide-on-phone d-flex align-center">
								<v-btn
									icon="mdi-playlist-play"
									variant="text"
									class="mr-1"
									aria-label="Queue Video"
									@click.stop="queueVideo(item.id)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Queue Video
									</v-tooltip>
									<v-icon>mdi-playlist-play</v-icon>
								</v-btn>

								<v-btn
									icon="mdi-plus"
									variant="text"
									class="mr-1"
									aria-label="Add to Playlist"
									@click.stop="openAddToPlaylistDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Add to Playlist
									</v-tooltip>
									<v-icon>mdi-plus</v-icon>
								</v-btn>

								<v-btn
									icon="mdi-pencil-outline"
									variant="text"
									class="mr-1"
									aria-label="Edit"
									@click.stop="openEditVideoDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Edit
									</v-tooltip>
									<v-icon>mdi-pencil-outline</v-icon>
								</v-btn>

								<v-btn
									icon="mdi-delete-outline"
									variant="text"
									aria-label="Delete"
									@click.stop="openDeleteDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Delete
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
		v-model="deleteDialog"
		width="auto"
	>
		<v-card>
			<v-card-title>
				Deleting {{ isDeletingMultiple ? `${selectedVideoIds.length} videos` : deletingVideo.title }}
			</v-card-title>
			<v-card-text>
				<span v-if="isDeletingMultiple">
					Do you really want to delete these {{ selectedVideoIds.length }} videos?
				</span>
				<span v-else>
					Do you really want to delete "{{ deletingVideo.title }}"?
				</span>
				Deleted videos are also taken out of the queue.

				<v-checkbox
					v-model="forceDelete"
					label="Force delete (removes from all playlists and random list)"
				/>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="closeDeleteDialog"
				>
					Cancel
				</v-btn>
				<v-btn
					color="error"
					variant="flat"
					:loading="isLoading"
					@click="confirmDelete"
				>
					Delete
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="scanDialog"
		persistent
		width="400"
	>
		<v-card>
			<v-card-title>Scanning Local Videos</v-card-title>
			<v-card-text>
				<div class="mb-2">
					Processing: {{ scanCurrent }} / {{ scanTotal }}
				</div>
				<v-progress-linear
					v-model="scanPercentage"
					height="8"
					rounded
				/>
				<div class="mt-2 text-caption text-truncate">
					{{ scanFilename }}
				</div>
			</v-card-text>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="createVideoDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				Add a new YouTube video
			</v-card-title>
			<v-card-text>
				<v-container>
					<v-row>
						<v-text-field
							v-model="searchInput"
							append-inner-icon="mdi-magnify"
							label="YouTube URL / Video ID"
							placeholder="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
							required
							hide-details
							:loading="isLoading"
						/>
					</v-row>
					<v-row v-if="selectedVideo.id">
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
								<v-text-field
									v-model="selectedVideo.title"
									label="Video Title"
									readonly
									hide-details
								/>
								<v-text-field
									v-model="selectedVideo.id"
									label="YouTube ID"
									readonly
									hide-details
								/>
							</div>
						</v-col>
					</v-row>
					<v-row>
						<v-checkbox
							v-model="addVideoToRandomPlaylist"
							label="Add To Random Playlist"
						/>
					</v-row>
					<v-row
						class="mb-0 mt-6"
					>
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
				<small>Creates a new YouTube video entry.</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="closeCreateVideoDialog"
				>
					Close
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="disableAddVideo"
					:loading="isLoading"
					@click="addNewVideo"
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

	<v-dialog
		v-model="addToPlaylistDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				Add {{ selectedVideoIds.length }} video(s) to Playlist
			</v-card-title>
			<v-card-text>
				<v-container>
					<v-row>
						<v-btn
							variant="tonal"
							prepend-icon="mdi-magnify"
							@click="openSelectPlaylistDialog"
						>
							Select Playlist
						</v-btn>
					</v-row>
					<v-row
						v-if="selectedPlaylist"
						class="mt-2"
					>
						<v-col
							cols="12"
							sm="6"
							class="half"
						>
							<v-img
								:src="selectedPlaylist?.thumbnail_url || placeholderImage"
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
								<v-text-field
									:model-value="selectedPlaylist?.title"
									label="Playlist"
									readonly
									hide-details
								/>
								<v-text-field
									:model-value="selectedPlaylist?.id"
									label="Playlist ID"
									readonly
									hide-details
								/>
							</div>
						</v-col>
					</v-row>
				</v-container>
				<small>Adds the selected video to the chosen playlist.</small>
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					variant="text"
					@click="closeAddToPlaylistDialog"
				>
					Close
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="!selectedPlaylist || selectedVideoIds.length === 0"
					:loading="isLoading"
					@click="addVideoToPlaylist"
				>
					Add
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<SelectPlaylistDialog
		ref="selectPlaylistDialog"
		@select-playlist="selectPlaylist"
	/>

	<v-snackbar
		v-model="snackbar"
		timeout="4000"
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
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { useCardGrid } from '@/cardGrid';
import ItemMenu from '@/components/ItemMenu.vue';
import SelectGameDialog from '@/composables/SelectGameDialog.vue';
import SelectPlaylistDialog from '@/composables/SelectPlaylistDialog.vue';
import { formatClock } from '@/duration';
import ky, { getErrorMessage } from '@/ky';
import { socket } from '@/socket';
import { openSheet, useTouch } from '@/touch';
import { countVideos, debounce, listTitles } from '@/utils';

const videos = ref([]);
const videoSearch = ref('');
const isLoading = ref(false);
const isTouch = useTouch();
const snackbar = ref(false);
const snackbarText = ref('');
const isScanning = ref(false);
const sourceFilter = ref('all');

// Always shown on larger windows
const showFilters = ref(false);
const viewMode = ref(localStorage.getItem('videos_view_mode') || 'grid');

watch(viewMode, newValue => {
	localStorage.setItem('videos_view_mode', newValue);
});

const sortBy = ref(localStorage.getItem('videos_sort_by') || 'created_at');

watch(sortBy, newValue => {
	localStorage.setItem('videos_sort_by', newValue);
});

const sortDesc = ref(localStorage.getItem('videos_sort_desc') === 'true');

watch(sortDesc, newValue => {
	localStorage.setItem('videos_sort_desc', newValue);
});

const sortOptions = [
	{ title: 'Date Added', value: 'created_at' },
	{ title: 'Title', value: 'title' },
	{ title: 'Video ID', value: 'id' },
	{ title: 'Length', value: 'length' },
	{ title: 'Game', value: 'gameTitle' },
];

const scanDialog = ref(false);
const scanCurrent = ref(0);
const scanTotal = ref(0);
const scanFilename = ref('');

const scanPercentage = computed(() => {
	if (scanTotal.value === 0) return 0;
	return (scanCurrent.value / scanTotal.value) * 100;
});

const createVideoDialog = ref(false);
const searchInput = ref('');
const selectedVideo = ref({});
const addVideoToRandomPlaylist = ref(true);
const defaultGame = ref(null);

const selectGameDialog = ref(null);
const selectedGame = ref(null);

const editVideoDialog = ref(false);
const editingVideo = ref({});
const originalEditingVideo = ref({});
const thumbnailFile = ref(null);

const deleteDialog = ref(false);
const deletingVideo = ref({});
const forceDelete = ref(false);
const isDeletingMultiple = ref(false);

const addToPlaylistDialog = ref(false);
const selectedVideoForPlaylist = ref({});
const selectPlaylistDialog = ref(null);
const selectedPlaylist = ref(null);

const selectionMode = ref(false);
const selectedVideoIds = ref([]);

const formatVideoLength = length => {
	return formatClock(length || 0);
};

const toggleSelectionMode = () => {
	selectionMode.value = !selectionMode.value;
	selectedVideoIds.value = [];
};

const toggleVideoSelection = videoId => {
	const index = selectedVideoIds.value.indexOf(videoId);
	if (index > -1) {
		selectedVideoIds.value.splice(index, 1);
	} else {
		selectedVideoIds.value.push(videoId);
	}
};

const isVideoSelected = videoId => selectedVideoIds.value.includes(videoId);

const getGameThumbnailURL = () => selectedGame.value?.thumbnail_url || placeholderImage;
const getGameTitle = () => selectedGame.value?.title || 'N/A';
const getGameID = () => selectedGame.value?.id || 'N/A';

const sortedVideos = computed(() => {
	const sourceFiltered = videos.value.filter(video => {
		if (sourceFilter.value === 'all') return true;
		return video.source_type === sourceFilter.value;
	});

	const searchFiltered = sourceFiltered.filter(video => {
		if (!videoSearch.value) return true;
		return video.title?.toLowerCase().includes(videoSearch.value.toLowerCase());
	});

	// Natural Sort Logic
	return searchFiltered.sort((a, b) => {
		const field = sortBy.value;
		let valA = a[field];
		let valB = b[field];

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

const areAllVisibleSelected = computed(() => {
	if (sortedVideos.value.length === 0) return false;
	return sortedVideos.value.every(video => selectedVideoIds.value.includes(video.id));
});

const toggleSelectAllVisible = () => {
	const visibleIds = sortedVideos.value.map(v => v.id);

	if (areAllVisibleSelected.value) {
		selectedVideoIds.value = selectedVideoIds.value.filter(id => !visibleIds.includes(id));
	} else {
		const newSet = new Set([...selectedVideoIds.value, ...visibleIds]);
		selectedVideoIds.value = Array.from(newSet);
	}
};

const { area, page, pageCount, pageItems, gridStyle, infoStyle } = useCardGrid(sortedVideos, { min: 180, max: 340, ratio: 16 / 9, info: 96, phoneColumns: 2 });

const disableAddVideo = computed(() => {
	if (!selectedVideo.value?.id || !selectedGame.value?.id) return true;
	const duplicate = videos.value.some(v => v.id === selectedVideo.value?.id);
	if (duplicate) return true;
	return !!selectedVideo.value?.age_restricted;
});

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

watch([videoSearch, sourceFilter, sortBy, sortDesc], () => {
	page.value = 1;
});

watch(searchInput, newValue => {
	if (createVideoDialog.value && newValue !== '') {
		searchForYouTubeVideosDebounced();
	} else if (!newValue && createVideoDialog.value) {
		selectedVideo.value = {};
	}
});

watch(editVideoDialog, newValue => {
	if (!newValue && defaultGame.value) {
		selectedGame.value = defaultGame.value;
	}
});

const fetchVideos = async () => {
	try {
		isLoading.value = true;
		videos.value = await ky.get('videos').json();
	} catch (error) {
		showSnackbar(`Error fetching videos: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const fetchDefaultGame = async () => {
	try {
		defaultGame.value = await ky.get('games/id/499973').json();
		if (!selectedGame.value) {
			selectedGame.value = defaultGame.value;
		}
	} catch (error) {
		showSnackbar(`Error fetching default game: ${await error?.response?.text() || error.message}`);
	}
};

const socketHandlers = {
	scan_start: data => {
		scanCurrent.value = 0;
		scanTotal.value = data.total;
		scanFilename.value = 'Starting scan...';
		scanDialog.value = true;
	},
	scan_progress: data => {
		scanCurrent.value = data.current;
		scanTotal.value = data.total;
		scanFilename.value = data.filename;
	},
	scan_complete: async result => {
		scanDialog.value = false;
		isScanning.value = false;

		if (result && result.added !== undefined) {
			showSnackbar(`Scan complete! Added: ${result.added}, Skipped: ${result.skipped}, Failed: ${result.failed}`);
		} else {
			showSnackbar('Scan complete!');
		}

		await fetchVideos();
	},
};

onMounted(async () => {
	// Before the first await: added later, they would stay behind when the page is left early
	for (const [event, handler] of Object.entries(socketHandlers)) socket.on(event, handler);

	await fetchDefaultGame();
	await fetchVideos();
});

onUnmounted(() => {
	for (const [event, handler] of Object.entries(socketHandlers)) socket.off(event, handler);
});

const showSnackbar = text => {
	snackbarText.value = text;
	snackbar.value = true;
};

const openCreateVideoDialog = () => {
	resetCreateVideoDialog();
	createVideoDialog.value = true;
};

const closeCreateVideoDialog = () => {
	createVideoDialog.value = false;
	resetCreateVideoDialog();
};

const resetCreateVideoDialog = () => {
	searchInput.value = '';
	selectedVideo.value = {};
	selectedGame.value = defaultGame.value;
	addVideoToRandomPlaylist.value = true;
};

const searchForYouTubeVideos = async () => {
	if (!searchInput.value) {
		selectedVideo.value = {};
		return;
	}

	const searchTerm = searchInput.value;
	try {
		isLoading.value = true;

		const data = await ky.post('youtube/get-video', { json: { videoId: searchTerm } }).json();

		if (!data) {
			showSnackbar('No YouTube video found with that ID/URL.');
			selectedVideo.value = {};
		} else {
			selectedVideo.value = data;
			if (data.age_restricted) {
				showSnackbar('Cannot add age-restricted videos.');
			}
		}
	} catch (error) {
		showSnackbar(`Error searching YouTube: ${await error?.response?.text() || error.message}`);
		selectedVideo.value = {};
	} finally {
		isLoading.value = false;
	}
};

const searchForYouTubeVideosDebounced = debounce(searchForYouTubeVideos, 500);

const addNewVideo = async () => {
	if (disableAddVideo.value) return;

	try {
		isLoading.value = true;

		await ky.put('videos', {
			json: {
				videoId: selectedVideo.value.id,
				gameId: selectedGame.value.id,
				addToRandomPlaylist: addVideoToRandomPlaylist.value,
			},
		}).json();

		await fetchVideos();

		closeCreateVideoDialog();
		showSnackbar('Successfully added YouTube video.');

	} catch (error) {
		showSnackbar(`Error adding video: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const scanLocalVideos = async () => {
	isScanning.value = true;

	try {
		await ky.post('videos/scan-local').json();
		showSnackbar('Scan started in background...');
	} catch (error) {
		showSnackbar(`Error starting scan: ${await error?.response?.text() || error.message}`);
		isScanning.value = false;
	}
};

const openEditVideoDialog = async video => {
	const original = videos.value.find(v => v.id === video.id);

	if (!original) return;
	editingVideo.value = { ...original };
	originalEditingVideo.value = { ...original };
	thumbnailFile.value = null;
	try {
		selectedGame.value = await ky.get(`games/id/${original.gameId}`).json();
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

		await fetchVideos();

		editVideoDialog.value = false;
		showSnackbar('Successfully edited video.');

	} catch (error) {
		let msg = error.message;
		try { msg = await error.response.text(); } catch { /* keep error.message */ }
		showSnackbar(`Error editing video: ${msg}`);
	} finally {
		isLoading.value = false;
	}
};

const openBulkDeleteDialog = () => {
	isDeletingMultiple.value = true;
	forceDelete.value = false;
	deleteDialog.value = true;
};

const openDeleteDialog = video => {
	isDeletingMultiple.value = false;
	deletingVideo.value = video;
	forceDelete.value = false;
	deleteDialog.value = true;
};

const closeDeleteDialog = () => {
	deleteDialog.value = false;
	deletingVideo.value = {};
	isDeletingMultiple.value = false;
};

const confirmDelete = async () => {
	if (isDeletingMultiple.value) {
		await deleteSelectedVideos();
	} else {
		await deleteSingleVideo(deletingVideo.value.id);
	}
};

const deleteSingleVideo = async videoId => {
	try {
		isLoading.value = true;

		await ky.post(`videos/id/${videoId}/delete`, {
			json: {
				force: forceDelete.value,
			},
		}).json();

		await fetchVideos();
		closeDeleteDialog();
		showSnackbar('Successfully deleted video.');

	} catch (error) {
		showSnackbar(`Error deleting video: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const deleteSelectedVideos = async () => {
	try {
		isLoading.value = true;

		const failed = [];
		let reason;

		for (const videoId of selectedVideoIds.value) {
			try {
				await ky.post(`videos/id/${videoId}/delete`, {
					json: {
						force: forceDelete.value,
					},
				}).json();
			} catch (error) {
				failed.push(videos.value.find(({ id }) => id === videoId)?.title ?? videoId);
				reason ??= await getErrorMessage(error);
			}
		}

		const count = selectedVideoIds.value.length;
		await fetchVideos();

		closeDeleteDialog();
		selectedVideoIds.value = [];
		selectionMode.value = false;

		if (failed.length) {
			showSnackbar(`Deleted ${count - failed.length} of ${countVideos(count)}. Failed: ${listTitles(failed)}. ${reason}`);
		} else {
			showSnackbar(`Successfully deleted ${countVideos(count)}.`);
		}

	} catch (error) {
		showSnackbar(`Error during bulk delete: ${error.message}`);
	} finally {
		isLoading.value = false;
	}
};

const sheetFor = item => ({ title: item.title, info: `${item.gameTitle} · ${formatVideoLength(item.length)}`, image: item.thumbnail_url, actions: actionsFor(item) });
// Touch screens have no hover buttons, so the whole video opens its actions
const onVideoClick = item => {
	if (selectionMode.value) toggleVideoSelection(item.id);
	else if (isTouch.value) openSheet(sheetFor(item));
};

const actionsFor = item => [
	{ title: 'Queue Video', prependIcon: 'mdi-playlist-play', onClick: () => queueVideo(item.id) },
	{ title: 'Add To Playlist', prependIcon: 'mdi-plus', onClick: () => openAddToPlaylistDialog(item) },
	{ title: 'Edit Video', prependIcon: 'mdi-pencil-outline', onClick: () => openEditVideoDialog(item) },
	{ title: 'Delete Video', prependIcon: 'mdi-delete-outline', color: 'error', onClick: () => openDeleteDialog(item) },
];

const openSelectGameDialog = () => selectGameDialog.value.open();

const selectGame = game => selectedGame.value = game;

const openAddToPlaylistDialog = (video = null) => {
	if (selectionMode.value && selectedVideoIds.value.length > 0) {
		selectedVideoForPlaylist.value = {};
	} else if (video) {
		selectedVideoForPlaylist.value = video;
		selectedVideoIds.value = [video.id];
	} else if (selectedVideoIds.value.length === 0) {
		showSnackbar('No videos selected.');
		return;
	}

	selectedPlaylist.value = null;
	addToPlaylistDialog.value = true;
};

const closeAddToPlaylistDialog = () => {
	addToPlaylistDialog.value = false;
	selectedVideoForPlaylist.value = {};
	selectedPlaylist.value = null;
	selectedVideoIds.value = [];
};

const openSelectPlaylistDialog = () => selectPlaylistDialog.value.open();

const selectPlaylist = playlist => selectedPlaylist.value = playlist;

const addVideoToPlaylist = async () => {
	if (!selectedPlaylist.value || selectedVideoIds.value.length === 0) return;

	try {
		isLoading.value = true;

		const videosToSend = videos.value.filter(v => selectedVideoIds.value.includes(v.id));

		videosToSend.sort((a, b) => {
			const field = sortBy.value;
			let valA = a[field];
			let valB = b[field];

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

		const sortedIds = videosToSend.map(v => v.id);

		await ky.put(`playlists/id/${selectedPlaylist.value.id}/video`, {
			json: { videoId: sortedIds },
		}).json();

		const count = selectedVideoIds.value.length;
		closeAddToPlaylistDialog();
		showSnackbar(`Successfully added ${count} video(s) to playlist.`);

		if (selectionMode.value) {
			selectionMode.value = false;
		}

	} catch (error) {
		let errorMessage;
		try {
			const errorText = await error.response.text();
			errorMessage = errorText;
		} catch (readError) {
			errorMessage = readError.message;
		}
		showSnackbar(`Error adding video to playlist: ${errorMessage}`);
	} finally {
		isLoading.value = false;
	}
};

const queueVideo = async videoId => {
	try {
		isLoading.value = true;

		await ky.put('queue/video', { json: { videoId } }).json();

		showSnackbar('Successfully queued video.');
	} catch (error) {
		showSnackbar(`Error queuing video: ${await error?.response?.text() || error.message}`);
	} finally {
		isLoading.value = false;
	}
};
</script>

<style scoped>
.v-card-title span {
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	display: block;
}
</style>
