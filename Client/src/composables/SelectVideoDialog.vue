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
				<v-toolbar-title>Select Video</v-toolbar-title>

				<v-spacer />

				<v-btn
					icon
					class="mr-2"
					:color="selectionMode ? 'primary' : ''"
					:aria-label="selectionMode ? 'Disable Multi-Select' : 'Enable Multi-Select'"
					@click="toggleSelectionMode"
				>
					<v-icon>mdi-checkbox-multiple-marked</v-icon>
					<v-tooltip
						activator="parent"
						location="bottom"
					>
						{{ selectionMode ? 'Disable Multi-Select' : 'Enable Multi-Select' }}
					</v-tooltip>
				</v-btn>
			</v-toolbar>

			<v-card-text class="flex-0-0">
				<v-row>
					<v-col
						cols="12"
						sm="9"
					>
						<v-text-field
							v-model="search"
							append-inner-icon="mdi-magnify"
							label="Video Name"
							hide-details
						/>
					</v-col>

					<v-col
						cols="12"
						sm="3"
					>
						<v-select
							v-model="filter"
							label="Filter"
							append-inner-icon="mdi-filter-menu"
							:items="['Title', 'Game']"
							multiple
							hide-details
						/>
					</v-col>
				</v-row>
			</v-card-text>

			<v-divider thickness="3" />

			<v-progress-linear
				:indeterminate="loading"
			/>

			<v-card-text
				style="position: relative; flex: 1 1 0;"
			>
				<v-virtual-scroll
					style="position: absolute; left: 0; right: 0; top: 0; bottom: 0;"
					:items="filteredVideos"
					item-height="100"
				>
					<template #default="{ item }">
						<v-list-item
							class="py-2"
							@click="onItemClick(item)"
						>
							<v-list-item-title>
								{{ item.title }}
							</v-list-item-title>

							<v-list-item-subtitle>
								{{ item.gameTitle }} · {{ formatVideoLength(item.length) }}
							</v-list-item-subtitle>

							<template #prepend>
								<div
									v-if="selectionMode"
									class="mr-4 d-flex align-center"
								>
									<v-checkbox-btn
										:model-value="isSelected(item)"
										@click.stop="toggleItem(item)"
									/>
								</div>

								<v-img
									:src="item.thumbnail_url"
									:lazy-src="placeholderImage"
									cover
									:aspect-ratio="16 / 9"
									width="125"
									class="mr-4"
								/>
							</template>
						</v-list-item>
					</template>
				</v-virtual-scroll>
			</v-card-text>

			<v-card-actions
				v-if="selectionMode"
				class="bg-surface"
				style="border-top: 1px solid rgba(255,255,255,0.12);"
			>
				<div class="px-4">
					{{ selectedItems.length }} videos selected
				</div>
				<v-spacer />
				<v-btn
					color="primary"
					variant="flat"
					:disabled="selectedItems.length === 0"
					@click="emitSelected"
				>
					Add Selected Videos
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { formatClock } from '@/duration';
import ky from '@/ky';

const emit = defineEmits(['selectVideo', 'select-videos']);
const loading = ref(false);
const dialog = ref(false);
const search = ref(null);
const videos = ref([]);

const filter = ref(['Title']);

const selectionMode = ref(false);
const selectedItems = ref([]);

const toggleSelectionMode = () => {
	selectionMode.value = !selectionMode.value;
	selectedItems.value = [];
};

const isSelected = item => {
	return selectedItems.value.some(v => v.id === item.id);
};

const toggleItem = item => {
	const index = selectedItems.value.findIndex(v => v.id === item.id);
	if (index === -1) {
		selectedItems.value.push(item);
	} else {
		selectedItems.value.splice(index, 1);
	}
};

const onItemClick = item => {
	if (selectionMode.value) {
		toggleItem(item);
	} else {
		selectVideo(item);
	}
};

const emitSelected = () => {
	emit('select-videos', selectedItems.value);
	dialog.value = false;
	selectionMode.value = false;
	selectedItems.value = [];
};

const formatVideoLength = length => {
	return formatClock(length);
};

const open = async () => {
	dialog.value = true;
	loading.value = true;
	videos.value = await ky.get('videos').json();
	loading.value = false;
};

const filteredVideos = computed(() => {
	return videos.value.filter(video => {
		if (!search.value) return true;

		const searchLower = search.value.toLowerCase();
		if (filter.value.includes('Title') && video.title.toLowerCase().includes(searchLower)) return true;
		if (filter.value.includes('Game') && video.gameTitle.toLowerCase().includes(searchLower)) return true;

		return false;
	});
});

const selectVideo = video => {
	emit('selectVideo', video);
	dialog.value = false;
};

defineExpose({
	open,
});
</script>
