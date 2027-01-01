/**
 * plugins/vuetify.js
 *
 * Framework documentation: https://vuetifyjs.com`
 */

// Styles
// Composables
import { createVuetify } from 'vuetify';

import '@fontsource-variable/hanken-grotesk';
import '@mdi/font/css/materialdesignicons.css';
import 'vuetify/styles';
import '@/styles.css';

const field = { variant: 'outlined', density: 'comfortable', color: 'primary' };
const rounded = 'var(--radius)';

// https://vuetifyjs.com/en/introduction/why-vuetify/#feature-guides
export default createVuetify({
	// The widths in styles.css. Vuetify's own are 840 and 1145.
	display: { thresholds: { md: 960, lg: 1280 } },
	theme: {
		defaultTheme: 'aotv',
		themes: {
			aotv: {
				dark: true,
				colors: {
					'background': '#161717',
					'surface': '#1f2121',
					'surface-bright': '#f2f2f0',
					'surface-light': '#2a2c2c',
					'surface-variant': '#2a2c2c',
					'on-surface-variant': '#e8e8e6',
					'raised': '#2a2c2c',
					'bar': '#111212',
					'primary': '#e6e8e5',
					'on-primary': '#161717',
					'error': '#e8796d',
					'on-error': '#2b0e0a',
					'warning': '#dcb36c',
					'success': '#83bb90',
					'info': '#93b4cc',
					// YouTube's older, darker red, since the current #ff0000 glares on a dark page
					'youtube': '#c4302b',
					'on-youtube': '#ffffff',
					'twitch': '#9146ff',
					'on-twitch': '#ffffff',
					'help': '#6cb6ff',
					'kofi': '#ffc94d',
				},
				variables: { 'border-opacity': 0.12, 'high-emphasis-opacity': 0.94, 'medium-emphasis-opacity': 0.68, 'disabled-opacity': 0.5 },
			},
		},
	},
	defaults: {
		VBtn: { rounded, elevation: 0 },
		VCard: { rounded, elevation: 0 },
		VAlert: { rounded },
		VTextField: field,
		VTextarea: field,
		VSelect: field,
		VCombobox: field,
		VNumberInput: { ...field, controlVariant: 'stacked' },
		VDateInput: { ...field, pickerProps: { color: 'primary', bgColor: 'raised' } },
		VFileInput: { ...field, prependIcon: '' },
		VSwitch: { color: 'primary', density: 'comfortable', inset: true },
		VCheckbox: { color: 'primary', density: 'comfortable' },
		VCheckboxBtn: { color: 'primary' },
		VImg: { transition: false },
		VSlider: { color: 'primary' },
		VTooltip: { openDelay: 300 },
		VDialog: { scrim: '#000' },
		VSnackbar: { color: 'raised', rounded },
	},
});
