<template>
	<p
		v-if="isLoaded && !queue.items.length && !planned.items.length"
		class="empty text-medium-emphasis"
	>
		Nothing is planned after this. With random playback on and videos to choose from, random videos play until you add something.
	</p>
	<!-- No animation for new and removed videos, only for those that change their place -->
	<TransitionGroup
		v-else
		tag="div"
		name="slot"
		:css="false"
		class="timeline"
	>
		<template
			v-for="({ key, video, from, start, end, day }, index) in slots"
			:key="key"
		>
			<h2 v-if="day">
				{{ day }}
			</h2>
			<div
				class="slot"
				v-bind="isTouch ? {} : dragRow(from, index)"
			>
				<time>{{ start }}<small>to {{ end }}</small></time>
				<div class="slot-box">
					<v-img
						:src="video.thumbnail_url"
						:lazy-src="placeholderImage"
						cover
						class="row-picture"
					/>
					<div class="row-text">
						<div class="row-title">
							{{ video.title }}
						</div>
						<div class="row-info text-medium-emphasis">
							{{ smAndDown ? lengthOf(video) : gameOf(video) }}
						</div>
					</div>
					<span
						v-if="!smAndDown"
						class="slot-length text-medium-emphasis"
					>{{ lengthOf(video) }}</span>
					<MoveButtons
						v-if="isTouch"
						:is-first="index === 0"
						:is-last="index === slots.length - 1"
						@up="move(index, index - 1)"
						@down="move(index, index + 1)"
					/>
					<v-btn
						v-else
						icon="mdi-arrow-collapse-up"
						size="small"
						variant="text"
						aria-label="Move To Top"
						@click="toStart(index)"
					/>
					<ItemMenu
						:actions="queueActions(video, index)"
						:title="video.title"
						:info="join(gameOf(video), lengthOf(video))"
						:image="video.thumbnail_url ?? undefined"
					/>
				</div>
			</div>
		</template>
	</TransitionGroup>
	<div
		v-if="planned.items.length"
		class="timeline planned"
	>
		<template
			v-for="({ video, start, end, day }, index) in plannedSlots"
			:key="index"
		>
			<h2 v-if="day">
				{{ day }}
			</h2>
			<div class="slot">
				<time>{{ start }}<small>to {{ end }}</small></time>
				<div class="slot-box">
					<v-img
						:src="video.thumbnail_url"
						:lazy-src="placeholderImage"
						cover
						class="row-picture"
					/>
					<div class="row-text">
						<div class="row-title">
							{{ video.title }}
						</div>
						<div class="row-info">
							{{ join('Random', smAndDown ? lengthOf(video) : gameOf(video)) }}
						</div>
					</div>
					<span
						v-if="!smAndDown"
						class="slot-length"
					>{{ lengthOf(video) }}</span>
				</div>
			</div>
		</template>
		<p v-if="planned.count > planned.items.length">
			And {{ planned.count - planned.items.length }} more random {{ planned.count - planned.items.length === 1 ? 'video' : 'videos' }}
		</p>
	</div>
</template>

<script setup>
import { computed } from 'vue';
import { useDisplay } from 'vuetify';

import placeholderImage from '@/assets/placeholder-500x700.jpg';
import ItemMenu from '@/components/ItemMenu.vue';
import MoveButtons from '@/components/MoveButtons.vue';
import { gameOf, isLoaded, join, lengthOf, move, planned, queue, queueActions, schedule, toStart } from '@/player';
import { useRowDrag } from '@/rowDrag';
import { useTouch } from '@/touch';

const { smAndDown } = useDisplay();
const isTouch = useTouch();
const { rows, dragRow } = useRowDrag(computed(() => queue.value.items), move);

const times = computed(() => schedule([...rows.value.map(({ item }) => item), ...planned.value.items]));
const plannedSlots = computed(() => planned.value.items.map((video, index) => ({ video, ...times.value[rows.value.length + index] })));
const slots = computed(() => {
	// The same video can be queued more than once
	const seen = {};
	return rows.value.map(({ item, from }, index) => {
		const id = item?.id;
		seen[id] = (seen[id] ?? 0) + 1;
		return { key: `${id}-${seen[id]}`, video: item || {}, from, ...times.value[index] };
	});
});
</script>
