import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import pluginVue from 'eslint-plugin-vue';
import globals from 'globals';

import { createBaseRules } from '../eslint.base.mjs';

export default [
	{
		ignores: ['dist/', 'node_modules/'],
	},
	js.configs.recommended,
	...pluginVue.configs['flat/recommended'],
	{
		plugins: {
			'@stylistic': stylistic,
			'simple-import-sort': simpleImportSort,
		},
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: {
				...globals.browser,
				process: 'readonly',
			},
		},
		rules: {
			...createBaseRules({ internalPattern: '^@/' }),
			'vue/html-indent': ['error', 'tab'],
			'vue/html-quotes': ['error', 'double'],
			'vue/block-order': ['error', { order: ['template', 'script', 'style'] }],
			'vue/padding-line-between-blocks': ['error', 'always'],
			'vue/define-macros-order': ['error', { order: ['defineProps', 'defineEmits'] }],
			'vue/html-self-closing': ['error', { html: { void: 'always', normal: 'always', component: 'always' } }],
			'vue/multi-word-component-names': 'off',
		},
	},
	{
		files: ['vite.config.js', 'vitest.config.js'],
		languageOptions: {
			globals: globals.nodeBuiltin,
		},
	},
];
