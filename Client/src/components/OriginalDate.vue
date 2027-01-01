<template>
	<v-date-input
		:model-value="modelValue"
		:input-format="typedFormat()"
		:first-day-of-week="formats.week_start"
		label="Original date"
		:hint="hint"
		persistent-hint
		clearable
		@input="readTyped"
		@paste="readPasted"
		@update:model-value="date => save(date && adapter.toISO(date))"
	/>
</template>

<script setup>
import { computed } from 'vue';
import { useDate } from 'vuetify';

import { formatDay, formats, typedFormat } from '@/formats';

const props = defineProps({
	// A day as YYYY-MM-DD, without time and time zone
	modelValue: { type: String, default: null },
	isLocal: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);
const adapter = useDate();

const hint = computed(() => [
	// 03/04/2016 alone could be either
	props.modelValue && formats.date.includes('MMM') && `${formatDay(props.modelValue)}.`,
	'When this was recorded or broadcast.',
	!props.isLocal && 'Empty uses the date from YouTube.',
].filter(Boolean).join(' '));

// Vuetify would read a year such as 0201, which is only half typed, or move years after 2999 by the time zone
const save = day => { if (!day || /^[12]\d{3}-/.test(day)) emit('update:modelValue', day || null); };

// Vuetify only reads the text when the field loses the focus. Until then, Save would stay disabled.
const readTyped = ({ target }) => {
	const parts = target.value.split(/\D/);
	const order = typedFormat().split(/[^A-Z]/);
	const [year, month, day] = ['YYYY', 'MM', 'DD'].map(part => parts[order.indexOf(part)]);
	if (!target.value) save(null);
	else if (year?.length === 4 && month?.length === 2 && day?.length === 2) save(`${year}-${month}-${day}`);
};

// 2016-03-14 means the same day in every format, but its digits would be read in the order of the chosen one
const readPasted = event => {
	const day = event.clipboardData.getData('text').trim();
	if (!/^[12]\d{3}-\d{2}-\d{2}$/.test(day) || new Date(day).toJSON()?.slice(0, 10) !== day) return;

	event.preventDefault();
	save(day);
};
</script>
