<template>
	<v-bottom-sheet
		v-model="sheet.open"
		max-width="560"
	>
		<v-card class="sheet">
			<div
				v-if="sheet.title"
				class="sheet-head"
			>
				<v-img
					v-if="sheet.image"
					:src="sheet.image"
					:aspect-ratio="16 / 9"
					width="96"
					cover
					class="row-picture"
				/>
				<div class="row-text">
					<div class="clamp-2">
						{{ sheet.title }}
					</div>
					<div class="row-info text-medium-emphasis">
						{{ sheet.info }}
					</div>
				</div>
			</div>
			<v-list>
				<v-list-item
					v-for="{ color, ...action } in sheet.actions"
					:key="action.title"
					v-bind="action"
					:base-color="color"
					min-height="52"
					@click="sheet.open = false"
				/>
			</v-list>
		</v-card>
	</v-bottom-sheet>
</template>

<script setup>
import { sheet } from '@/touch';
</script>
