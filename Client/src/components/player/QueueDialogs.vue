<template>
	<SelectVideoDialog
		ref="videoPicker"
		@select-video="addVideo"
		@select-videos="addVideos"
	/>
	<SelectPlaylistDialog
		ref="playlistPicker"
		@select-playlist="selected => { playlist = selected; dialog.name = 'confirm-playlist'; }"
	/>
	<AddRandomVideosDialog
		ref="randomPicker"
		@add-random-videos="addRandom"
	/>

	<v-dialog
		:model-value="dialog.name === 'confirm-playlist'"
		max-width="460"
		@update:model-value="dialog.name = ''"
	>
		<v-card title="Queue playlist">
			<v-card-text>
				<v-img
					:src="playlist?.thumbnail_url"
					:lazy-src="placeholderImage"
					:aspect-ratio="16 / 9"
					cover
					class="mb-4 row-picture"
				/>
				<div class="row-title">
					{{ playlist?.title }}
				</div>
				<div class="text-medium-emphasis">
					{{ countVideos(playlist?.videoCount ?? 0) }} · {{ formatClock(playlist?.playlistLength) }}
				</div>
			</v-card-text>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="dialog.name = ''"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					@click="addPlaylist(playlist.id)"
				>
					Add Playlist
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		:model-value="dialog.name === 'position'"
		max-width="400"
		@update:model-value="dialog.name = ''"
	>
		<v-card title="Edit position">
			<v-card-text>
				<v-number-input
					v-model="position"
					:min="1"
					:max="queue.items.length"
					label="New Position"
					hide-details
				/>
			</v-card-text>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="dialog.name = ''"
				>
					Cancel
				</v-btn>
				<v-btn
					color="primary"
					variant="flat"
					:disabled="!position"
					@click="move(dialog.index, position - 1)"
				>
					Save
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-dialog
		:model-value="dialog.name === 'clear'"
		max-width="400"
		@update:model-value="dialog.name = ''"
	>
		<v-card
			title="Clear the entire queue?"
			:text="`This removes ${countVideos(queue.items.length)} from the queue. The videos themselves stay in your library.`"
		>
			<v-card-actions>
				<v-btn
					variant="text"
					@click="dialog.name = ''"
				>
					Cancel
				</v-btn>
				<v-btn
					color="error"
					variant="flat"
					@click="clear"
				>
					Clear Queue
				</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>

	<v-snackbar
		v-model="isPreparing"
		:timeout="WAIT_LIMIT"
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
		v-model="message.show"
		timeout="3000"
	>
		{{ message.text }}
		<template #actions>
			<v-btn
				variant="text"
				@click="message.show = false"
			>
				Close
			</v-btn>
		</template>
	</v-snackbar>
</template>

<script setup>
import { ref, watch } from 'vue';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import AddRandomVideosDialog from '@/composables/AddRandomVideosDialog.vue';
import SelectPlaylistDialog from '@/composables/SelectPlaylistDialog.vue';
import SelectVideoDialog from '@/composables/SelectVideoDialog.vue';
import { formatClock } from '@/duration';
import { addPlaylist, addRandom, addVideo, addVideos, clear, dialog, isPreparing, message, move, queue, WAIT_LIMIT } from '@/player';
import { countVideos } from '@/utils';

const videoPicker = ref(null);
const playlistPicker = ref(null);
const randomPicker = ref(null);
const playlist = ref(null);
const position = ref(1);

watch(() => dialog.name, name => {
	const picker = { video: videoPicker, playlist: playlistPicker, random: randomPicker }[name];
	if (picker) {
		picker.value.open();
		dialog.name = '';
	}
	if (name === 'position') position.value = dialog.index + 1;
});
</script>
