<template>
	<div class="page">
		<div class="page-toolbar">
			<v-btn
				color="primary"
				variant="outlined"
				prepend-icon="mdi-plus"
				@click="openCreateGameDialog"
			>
				Add game
			</v-btn>
			<v-text-field
				v-model="gameSearch"
				label="Search games"
				append-inner-icon="mdi-magnify"
				variant="solo-filled"
				density="compact"
				hide-details
				max-width="320"
				style="flex-basis: 120px;"
			/>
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
			<v-pagination
				v-if="viewMode === 'grid'"
				v-model="page"
				:length="pageCount"
				:total-visible="5"
				density="compact"
			/>
		</div>

		<p
			v-if="!sortedGames.length"
			class="pa-8 text-center text-medium-emphasis"
		>
			No games found.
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
					<v-card v-bind="props">
						<div class="position-relative">
							<v-img
								:src="item.thumbnail_url"
								:lazy-src="placeholderImage"
								cover
								:aspect-ratio="5 / 7"
							/>

							<v-overlay
								v-if="item.id !== '499973'"
								:model-value="canHover && isHovering"
								contained
								class="align-center justify-center"
								scrim="#000000"
							>
								<div class="d-flex ga-2">
									<v-btn
										icon="mdi-movie-open-plus"
										size="small"
										color="blue-darken-1"
										variant="flat"
										@click="openAssignGameDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Assign Game to Videos
										</v-tooltip>
										<v-icon>mdi-movie-open-plus</v-icon>
									</v-btn>
									<v-btn
										icon="mdi-trash-can"
										size="small"
										color="red-darken-1"
										variant="flat"
										@click="openDeleteDialog(item)"
									>
										<v-tooltip
											activator="parent"
											location="top"
											:eager="false"
										>
											Delete Game
										</v-tooltip>
										<v-icon>mdi-trash-can</v-icon>
									</v-btn>
								</div>
							</v-overlay>
							<ItemMenu
								v-if="!canHover"
								class="card-menu"
								:actions="actionsFor(item)"
							/>
						</div>
						<div
							class="card-info"
							:style="infoStyle"
						>
							<div
								class="card-title clamp-1"
								:title="item.title"
							>
								{{ item.title }}
							</div>
							<div class="clamp-1">
								ID: {{ item.id }}
							</div>
							<div class="clamp-1">
								{{ item.videoCount }} {{ item.videoCount === 1 ? 'video' : 'videos' }}
							</div>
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
				:items="sortedGames"
				height="100%"
				item-height="120"
			>
				<template #default="{ item }">
					<v-list-item
						class="draggable-item py-2 mb-1 rounded"
						link
						:class="{
							'drag-source': draggedItem && draggedItem.id === item.id,
							'drag-target': dragOverItem && dragOverItem.id === item.id && draggedItem && draggedItem.id !== item.id
						}"
						draggable="true"
						@dragstart="onDragStart($event, item)"
						@dragenter.prevent="onDragEnter(item)"
						@dragover.prevent
						@dragend="onDragEnd"
						@drop="onDrop($event, item)"
					>
						<template #prepend>
							<v-icon
								class="hide-on-phone mr-4 cursor-grab"
								color="grey-darken-1"
							>
								mdi-drag-horizontal-variant
							</v-icon>

							<v-img
								:src="item.thumbnail_url || placeholderImage"
								:lazy-src="placeholderImage"
								cover
								width="80"
								:aspect-ratio="3 / 4"
								class="poster mr-4 rounded"
							/>
						</template>

						<v-list-item-title class="text-h6">
							{{ item.title }}
						</v-list-item-title>

						<v-list-item-subtitle class="mt-1">
							<strong>Twitch ID:</strong> {{ item.id }}
							<span class="mx-2">•</span>
							<strong>Videos:</strong> {{ item.videoCount }}
						</v-list-item-subtitle>

						<template #append>
							<ItemMenu
								class="phone-only"
								:actions="actionsFor(item)"
							/>
							<div class="hide-on-phone d-flex align-center">
								<v-btn
									v-if="item.id !== '499973'"
									icon="mdi-movie-open-plus"
									variant="text"
									color="blue-darken-1"
									class="mr-1"
									@click="openAssignGameDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Assign to Videos
									</v-tooltip>
									<v-icon>mdi-movie-open-plus</v-icon>
								</v-btn>

								<v-btn
									v-if="item.id !== '499973'"
									icon="mdi-trash-can"
									variant="text"
									color="red-darken-1"
									@click="openDeleteDialog(item)"
								>
									<v-tooltip
										activator="parent"
										location="top"
									>
										Delete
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

	<SelectVideoDialog
		ref="selectVideoDialog"
		@select-videos="assignGameToVideos"
		@select-video="(video) => assignGameToVideos([video])"
	/>

	<v-dialog
		v-model="createGameDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				<span class="text-h5">Add a new game</span>
			</v-card-title>
			<v-card-text>
				<v-row
					v-if="!twitchConfigured"
					class="mb-4"
				>
					<v-alert
						type="warning"
						variant="tonal"
					>
						Searching and adding games requires the Twitch integration.
						Set your Twitch Client ID and Client Secret in
						<router-link to="/settings">Settings</router-link>.
					</v-alert>
				</v-row>
				<v-row>
					<v-text-field
						v-model="searchInput"
						:disabled="isLoading || !twitchConfigured"
						:loading="isLoading"
						:error-messages="searchErrorMessages"
						label="Search by Name or ID"
						append-inner-icon="mdi-magnify"
						placeholder="Just Chatting or ID=509658"
						required
						variant="solo-filled"
						hide-details="auto"
					/>
				</v-row>
			</v-card-text>
			<v-card-text
				class="mt-4"
				style="position: relative; height: min(800px, 60dvh);"
			>
				<v-virtual-scroll
					style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
					:items="checkboxBasedSearchedGames"
					item-height="150"
				>
					<template #default="{ item }">
						<v-list-item
							class="py-2"
							:disabled="isLoading"
							@click="!item.isAdded && addNewGame(item)"
						>
							<v-list-item-title class="text-h5 font-weight-bold">
								{{ item.name }}
							</v-list-item-title>
							<v-list-item-subtitle v-if="item.isAdded">
								Already added
							</v-list-item-subtitle>
							<template #prepend>
								<v-img
									:src="item.box_art_url"
									:lazy-src="placeholderImage"
									cover
									:aspect-ratio="3 / 4"
									width="100"
									class="poster mr-4"
								/>
							</template>
						</v-list-item>
					</template>
				</v-virtual-scroll>
			</v-card-text>
			<v-card-actions>
				<div class="d-flex flex-column text-center">
					<v-checkbox
						v-model="addMultipleGames"
						label="Add multiple games"
						hide-details
						density="compact"
					/>
					<v-checkbox
						v-model="checkboxShowAdded"
						label="Show added"
						hide-details
						density="compact"
					/>
					<span v-if="filteredSearchedGames.length">Found {{ filteredSearchedGames.length }} games ({{ filteredSearchedGames.filter(g => g.isAdded).length }} already added)</span>
					<span v-else>No games were found with that name or ID</span>
				</div>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="createGameDialog = false"
				>
					Close
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		v-model="deleteDialog"
		width="auto"
	>
		<v-card>
			<v-card-title>Deleting {{ deletingGame.title }}</v-card-title>
			<v-card-text>Do you really want to delete {{ deletingGame.title }}?</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn
					color="red-darken-1"
					variant="text"
					@click="deletingGame = false"
				>
					Cancel
				</v-btn>
				<v-btn
					color="green-darken-1"
					variant="text"
					:loading="isLoading"
					@click="deleteGame(deletingGame)"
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
import { computed, onMounted, ref, watch } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { useCardGrid } from '@/cardGrid';
import ItemMenu from '@/components/ItemMenu.vue';
import SelectVideoDialog from '@/composables/SelectVideoDialog.vue';
import ky, { getErrorMessage, isLoading } from '@/ky';
import { canHover, debounce } from '@/utils';

const createGameDialog = ref(false);
const snackbar = ref(false);
const snackbarText = ref('');
const games = ref([]);
const searchedGames = ref([]);
const searchErrorMessages = ref('');
const checkboxShowAdded = ref(false);
const addMultipleGames = ref(false);
const viewMode = ref(localStorage.getItem('games_view_mode') || 'grid');

const draggedItem = ref(null);
const dragOverItem = ref(null);

const onDragStart = (event, item) => {
	draggedItem.value = item;
	event.dataTransfer.effectAllowed = 'move';
};

const onDragEnter = item => {
	if (item.id !== draggedItem.value?.id) {
		dragOverItem.value = item;
	}
};

const onDragEnd = () => {
	draggedItem.value = null;
	dragOverItem.value = null;
};

const onDrop = (event, targetItem) => {
	const sourceItem = draggedItem.value;
	if (!sourceItem || sourceItem.id === targetItem.id) {
		onDragEnd();
		return;
	}
	moveGame(sourceItem, targetItem);
	onDragEnd();
};

const moveGame = async (sourceItem, targetItem) => {
	const newIndex = sortedGames.value.findIndex(g => g.id === targetItem.id) + 1;

	try {
		isLoading.value = true;
		await ky.post('games/order', {
			json: {
				id: sourceItem.id,
				newIndex,
			},
		}).json();

		await fetchGames();
		snackbarText.value = 'Game moved successfully.';
		snackbar.value = true;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbarText.value = message;
		snackbar.value = true;
	} finally {
		isLoading.value = false;
	}
};

watch(viewMode, newValue => {
	localStorage.setItem('games_view_mode', newValue);
});

const selectVideoDialog = ref(null);
const gameForAssignment = ref(null);

const openAssignGameDialog = game => {
	gameForAssignment.value = game;
	selectVideoDialog.value.open();
};

const assignGameToVideos = async videos => {
	if (!videos || videos.length === 0 || !gameForAssignment.value) return;

	try {
		isLoading.value = true;
		let successCount = 0;
		let failCount = 0;

		for (const video of videos) {
			try {
				await ky.post(`videos/id/${video.id}`, { json: { gameId: gameForAssignment.value.id } }).json();
				successCount++;
			} catch (e) {
				console.error(e);
				failCount++;
			}
		}
		await fetchGames();
		snackbarText.value = failCount > 0
			? `Assigned game to ${successCount} videos. Failed: ${failCount}.`
			: `Successfully assigned game "${gameForAssignment.value.title}" to ${successCount} videos.`;
		snackbar.value = true;
	} catch (error) {
		const message = await error.response?.text() || error.message;
		snackbarText.value = message;
		snackbar.value = true;
	} finally {
		isLoading.value = false;
		gameForAssignment.value = null;
	}
};

const filteredSearchedGames = computed(() => {
	const filtered = [];
	for (const game of searchedGames.value) {
		let isAdded = false;
		if (games.value.some(otherGame => otherGame.id === game.id)) isAdded = true;
		filtered.push({ ...game, isAdded });
	}
	return filtered;
});

const checkboxBasedSearchedGames = computed(() => {
	return filteredSearchedGames.value.filter(game => !game.isAdded || checkboxShowAdded.value);
});

const deleteDialog = ref(false);
const deletingGame = ref(false);
const gameSearch = ref('');

watch(deletingGame, newValue => { deleteDialog.value = !!newValue; });

const sortedGames = computed(() => {
	return games.value.filter(game => {
		if (!gameSearch.value) return true;
		return game.title.toLowerCase().includes(gameSearch.value.toLowerCase());
	});
});

const { area, page, pageCount, pageItems, gridStyle, infoStyle } = useCardGrid(sortedGames, { min: 110, max: 200, ratio: 5 / 7, info: 80, phoneColumns: 3 });

const fetchGames = async () => {
	games.value = await ky.get('games').json();
};

onMounted(fetchGames);

const twitchConfigured = ref(true);

const checkTwitchConfigured = async () => {
	try {
		const settings = await ky.get('settings').json();
		twitchConfigured.value = Boolean(settings.twitch?.client_id && settings.twitch?.client_secret);
	} catch {
		twitchConfigured.value = true;
	}
};

const openCreateGameDialog = () => {
	checkTwitchConfigured();
	searchedGames.value = [];
	searchInput.value = '';
	createGameDialog.value = true;
};

const addNewGame = async category => {
	const twitchGameID = category.id;
	const isDuplicate = games.value.some(game => game.title === category.name || game.id === twitchGameID);

	if (isDuplicate) {
		console.error('Game already exists.');
		return;
	}

	try {
		await ky.put('games', { json: { twitchGameId: category.id } }).json();
		await fetchGames();
		if (!addMultipleGames.value) createGameDialog.value = false;
		snackbarText.value = 'Successfully added game.';
		snackbar.value = true;
	} catch (error) {
		const message = await getErrorMessage(error);
		snackbarText.value = message;
		snackbar.value = true;
	}
};

const actionsFor = item => {
	const position = games.value.findIndex(({ id }) => id === item.id);
	const [previous, next] = [games.value[position - 1], games.value[position + 1]];

	return [
		// Rows cannot be dragged on a touch screen
		!gameSearch.value && previous && { title: 'Move Up', prependIcon: 'mdi-arrow-up', onClick: () => moveGame(item, previous) },
		!gameSearch.value && next && { title: 'Move Down', prependIcon: 'mdi-arrow-down', onClick: () => moveGame(item, next) },
		item.id !== '499973' && { title: 'Assign Game to Videos', prependIcon: 'mdi-movie-open-plus', onClick: () => openAssignGameDialog(item) },
		item.id !== '499973' && { title: 'Delete Game', prependIcon: 'mdi-trash-can', color: 'red', onClick: () => openDeleteDialog(item) },
	];
};

const openDeleteDialog = item => { deletingGame.value = item; };

const deleteGame = async game => {
	try {
		await ky.post(`games/id/${game.id}/delete`, { json: { force: game.videoCount > 0 } }).json();
		await fetchGames();
		snackbarText.value = 'Successfully deleted game.';
		snackbar.value = true;
		deleteDialog.value = false;
	} catch (error) {
		const message = await getErrorMessage(error);
		snackbarText.value = message;
		snackbar.value = true;
	}
};

const searchInput = ref('');
watch(searchInput, newValue => { if (newValue) searchForGameOnTwitch(); });

const searchForGameOnTwitch = debounce(async () => {
	searchErrorMessages.value = '';
	const searchTerm = searchInput.value.toLocaleLowerCase();
	try {
		const result = await ky.post('twitch/search-games', { json: { name: searchTerm } }).json();
		if (!result.length) {
			searchErrorMessages.value = 'No games were found with that name';
			return;
		}
		searchedGames.value = result;
	} catch (error) {
		snackbarText.value = await getErrorMessage(error);
		snackbar.value = true;
	}
}, 500);
</script>

<style scoped>
.cursor-grab { cursor: grab; }
.cursor-grab:active { cursor: grabbing; }
.draggable-item {
	transition: all 0.2s ease-in-out;
	border: 2px solid transparent !important;
}
.drag-source {
	opacity: 0.4;
	background-color: #E0E0E0;
	box-shadow: none !important;
}
.drag-target {
	border-color: rgb(var(--v-theme-primary)) !important;
	background-color: rgba(var(--v-theme-primary), 0.08);
	transform: scale(1.005);
	z-index: 1;
}
</style>
