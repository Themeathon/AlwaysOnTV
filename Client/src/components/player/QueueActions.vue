<template>
	<div class="queue-actions">
		<template v-if="!menu">
			<v-btn
				v-for="{ title, prependIcon, onClick } in adds"
				:key="title"
				:prepend-icon="prependIcon"
				variant="text"
				@click="onClick"
			>
				{{ title }}
			</v-btn>
		</template>
		<v-menu
			v-else
			location="bottom end"
		>
			<template #activator="{ props: menuProps }">
				<v-btn
					v-bind="menuProps"
					color="primary"
					variant="flat"
					prepend-icon="mdi-plus"
					append-icon="mdi-chevron-down"
				>
					Add
				</v-btn>
			</template>
			<v-list>
				<v-list-item
					v-for="add in adds"
					:key="add.title"
					v-bind="add"
				/>
			</v-list>
		</v-menu>
		<v-btn
			variant="text"
			:prepend-icon="menu ? undefined : 'mdi-close'"
			:disabled="!queue.items.length"
			@click="dialog.name = 'clear'"
		>
			Clear
		</v-btn>
	</div>
</template>

<script setup>
import { dialog, queue } from '@/player';

defineProps({ menu: Boolean });

const adds = [
	{ title: 'Video', prependIcon: 'mdi-movie-open-plus-outline', onClick: () => { dialog.name = 'video'; } },
	{ title: 'Playlist', prependIcon: 'mdi-playlist-plus', onClick: () => { dialog.name = 'playlist'; } },
	{ title: 'Random', prependIcon: 'mdi-shuffle-variant', onClick: () => { dialog.name = 'random'; } },
];
</script>
