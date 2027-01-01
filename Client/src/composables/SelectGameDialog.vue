<template>
	<v-dialog
		v-model="dialog"
		:fullscreen="$vuetify.display.xs"
		max-width="860"
		height="86%"
	>
		<v-card>
			<v-toolbar
				color="transparent"
			>
				<v-btn
					icon
					dark
					aria-label="Close"
					@click="dialog = false"
				>
					<v-icon>mdi-close</v-icon>
				</v-btn>
				<v-toolbar-title>Select Game</v-toolbar-title>
			</v-toolbar>

			<v-card-text>
				<v-text-field
					v-model="search"
					append-inner-icon="mdi-magnify"
					label="Game Name"
					:loading="isLoading"
					hide-details
				/>
			</v-card-text>

			<v-card-text
				style="position: relative; height:100%;"
			>
				<v-virtual-scroll
					style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
					:items="filteredGames"
					item-height="150"
				>
					<template #default="{ item }">
						<v-list-item
							v-if="item.id === 'add-game'"
							class="py-2"
							@click="openCreateGameDialog"
						>
							<v-list-item-title>
								{{ item.title }}
							</v-list-item-title>

							<template #prepend>
								<v-img
									:src="item.thumbnail_url"
									:lazy-src="placeholderImage"
									cover
									:aspect-ratio="3 / 4"
									width="100"
									class="poster mr-4"
								/>
							</template>
						</v-list-item>
						<v-list-item
							v-else
							class="py-2"
							@click="selectGame(item)"
						>
							<v-list-item-title>
								{{ item.title }}
							</v-list-item-title>

							<template #prepend>
								<v-img
									:src="item.thumbnail_url"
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
		</v-card>
	</v-dialog>

	<!-- Create Game -->
	<v-dialog
		v-model="createGameDialog"
		width="800"
	>
		<v-card>
			<v-card-title>
				Add a new game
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
						:disabled="!twitchConfigured"
						:loading="isLoading"
						:error-messages="searchErrorMessages"
						label="Search by Name or ID"
						append-inner-icon="mdi-magnify"
						placeholder="Just Chatting or ID=509658"
						required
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
					:items="filteredSearchedGames"
					item-height="150"
				>
					<template #default="{ item }">
						<v-list-item
							class="py-2"
							:disabled="isLoading"
							@click="addNewGame(item)"
						>
							<v-list-item-title>
								{{ item.name }}
							</v-list-item-title>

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
				<span>Found {{ filteredSearchedGames.length }} games</span>
				<v-spacer />
				<v-btn
					variant="text"
					@click="createGameDialog = false"
				>
					Close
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
import { computed, ref, watch } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import ky, { getErrorMessage } from '@/ky';
import { debounce } from '@/utils';

const emit = defineEmits(['selectGame']);

const searchErrorMessages = ref('');

const dialog = ref(false);
const search = ref(null);
const games = ref([]);
const isLoading = ref(false);

const open = async () => {
	dialog.value = true;

	isLoading.value = true;
	try {
		games.value = await ky.get('games').json();
	} finally {
		isLoading.value = false;
	}
};

const filteredGames = computed(() => {
	const filtered = games.value.filter(game => {
		if (!search.value) return true;

		return game.title.toLowerCase().includes(search.value.toLowerCase());
	});

	filtered.unshift({
		id: 'add-game',
		title: 'Add New Game...',
	});

	return filtered;
});

const snackbar = ref(false);
const snackbarText = ref('');

const searchInput = ref('');
const searchedGames = ref([]);
const createGameDialog = ref(false);

const filteredSearchedGames = computed(() => {
	const filtered = [];

	for (const game of searchedGames.value) {
		if (games.value.some(otherGame => otherGame.id === game.id)) {continue;}

		filtered.push(game);
	}

	return filtered;
});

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
	searchInput.value = '';
	searchErrorMessages.value = '';
	searchedGames.value = [];
	createGameDialog.value = true;
};

watch(searchInput, newValue => {
	if (newValue === '') return;

	searchForGameOnTwitch();
});

const searchForGameOnTwitch = debounce(async () => {
	searchErrorMessages.value = '';

	const searchTerm = searchInput.value.toLocaleLowerCase();

	try {
		isLoading.value = true;

		const results = await ky
			.post('twitch/search-games', {
				json: {
					name: searchTerm,
				},
			})
			.json();

		if (!results.length) {
			searchErrorMessages.value = 'No games were found with that name.';
			return;
		}

		searchedGames.value = results;
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
}, 500);

const addNewGame = async category => {
	const twitchGameID = category.id;

	// Check if the game already exists in the list
	const isDuplicate = games.value.some(
		game => game.title === category.name || game.id === twitchGameID,
	);

	if (isDuplicate) {
		console.error('Game already exists.');
		return;
	}

	try {
		isLoading.value = true;

		await ky
			.put('games', {
				json: {
					twitchGameId: category.id,
				},
			})
			.json();

		games.value = await ky.get('games').json();

		const addedGame = games.value.find(game => game.id === twitchGameID);

		createGameDialog.value = false;

		snackbar.value = true;
		snackbarText.value = 'Successfully added game.';

		selectGame(addedGame);
	} catch (error) {
		const message = await getErrorMessage(error);

		snackbar.value = true;
		snackbarText.value = message;
	} finally {
		isLoading.value = false;
	}
};

const selectGame = game => {
	emit('selectGame', game);

	dialog.value = false;
};

defineExpose({
	open,
});
</script>
