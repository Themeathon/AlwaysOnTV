import { computed, reactive } from 'vue';
import { useDisplay } from 'vuetify';

import { canHover } from '@/utils';

// Where nothing can hover and rows cannot be dragged. Phone-sized windows count too.
export function useTouch() {
	const { xs } = useDisplay();
	return computed(() => !canHover || xs.value);
}

// The one sheet at the bottom of the screen that shows the actions of a video, playlist or game
export const sheet = reactive({ open: false, title: '', info: '', image: '', actions: [] });
export const openSheet = ({ title = '', info = '', image = '', actions }) => Object.assign(sheet, { open: true, title, info, image, actions: actions.filter(Boolean) });
