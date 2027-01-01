<template>
	<p
		v-if="isLoaded && !history.length"
		class="empty text-medium-emphasis"
	>
		The history is empty.
	</p>
	<div
		v-for="(video, index) in history"
		:key="`${video.id}-${index}`"
		class="row"
	>
		<span class="row-time text-medium-emphasis">{{ playedAt(video) }}</span>
		<div class="row-text">
			<div class="row-title">
				{{ video.title }}
			</div>
			<div class="row-info text-medium-emphasis">
				{{ join(gameOf(video), video.length ? formatClock(video.length) : lengthOf(video)) }}
			</div>
		</div>
		<ItemMenu
			:actions="historyActions(video)"
			:title="video.title"
			:info="`Played at ${playedAt(video)}`"
			:image="video.thumbnail_url ?? undefined"
		/>
	</div>
</template>

<script setup>
import ItemMenu from '@/components/ItemMenu.vue';
import { formatClock } from '@/duration';
import { gameOf, history, historyActions, isLoaded, join, lengthOf, playedAt } from '@/player';
</script>
