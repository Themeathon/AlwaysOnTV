// Plugins
import { fileURLToPath, URL } from 'node:url';

import vue from '@vitejs/plugin-vue';
// Utilities
import { defineConfig } from 'vite';
import vuetify, { transformAssetUrls } from 'vite-plugin-vuetify';

// Same origin as in production, where the server delivers the web interface itself. The Host header stays
// localhost:8087 (no changeOrigin), since the server compares it with Origin and builds sign-in URLs from it.
const backend = { target: 'http://localhost:8085' };

// https://vitejs.dev/config/
export default defineConfig({
	plugins: [
		vue({
			template: { transformAssetUrls },
		}),
		// https://github.com/vuetifyjs/vuetify-loader/tree/next/packages/vite-plugin
		vuetify({
			autoImport: true,
		}),
	],
	define: { 'process.env': {} },
	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url)),
		},
		extensions: ['.js', '.json', '.jsx', '.mjs', '.ts', '.tsx', '.vue'],
	},
	server: {
		port: 8087,
		open: '/',
		proxy: {
			'/api': backend,
			'/auth': backend,
			'/thumbnails': backend,
			'/socket.io': { ...backend, ws: true },
		},
	},
});
