import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { defineConfig } from 'eslint/config';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';

import { createBaseRules } from '../eslint.base.mjs';

export default defineConfig([
	{
		ignores: [
			'node_modules/',
			'public/',
			'data/',
			'backups/',
			'cache_downloads/',
			'bin/',
			'migrations/old/',
			'.update-staging/',
			'.update-previous/',
		],
	},
	{
		extends: [js.configs.recommended],
		plugins: {
			js,
			'@stylistic': stylistic,
			'simple-import-sort': simpleImportSort,
		},
		languageOptions: {
			ecmaVersion: 'latest',
			sourceType: 'module',
			globals: globals.nodeBuiltin,
		},
		rules: createBaseRules({ internalPattern: '^#(db|utils)/' }),
	},
]);
