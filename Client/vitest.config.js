import { fileURLToPath, URL } from 'node:url';

import vue from '@vitejs/plugin-vue';
import vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		vue({
			template: { transformAssetUrls },
		}),
		vuetify({
			autoImport: true,
			styles: 'none',
		}),
	],
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url)),
		},
		extensions: ['.js', '.json', '.jsx', '.mjs', '.ts', '.tsx', '.vue'],
	},
	test: {
		environment: 'happy-dom',
		setupFiles: ['./test/setup.js'],
		css: false,
		server: {
			deps: {
				inline: ['vuetify'],
			},
		},
	},
});
