<template>
	<section class="now">
		<v-img
			:src="current.thumbnail_url"
			:lazy-src="placeholderImage"
			:aspect-ratio="16 / 9"
			cover
			class="row-picture"
		/>
		<div class="now-body">
			<div>
				<h2 class="now-title clamp-2">
					{{ current.title ?? (isLoaded ? 'Nothing is playing' : 'Loading') }}
				</h2>
				<p class="text-medium-emphasis">
					{{ join(gameOf(current), current.id && length && `${short(timeLeft)} left`) }}
				</p>
			</div>
			<Seek />
			<Controls />
		</div>
	</section>
</template>

<script setup>
import placeholderImage from '@/assets/placeholder-500x700.jpg';
import { current, gameOf, isLoaded, join, length, short, timeLeft } from '@/player';

import Controls from './Controls.vue';
import Seek from './Seek.vue';
</script>
