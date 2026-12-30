import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { ESLint } from 'eslint';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';

import { createBaseRules, NODE_BUILTINS } from '../../eslint.base.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const fix = process.argv.includes('--fix');

const eslint = new ESLint({
	cwd: repoRoot,
	overrideConfigFile: true,
	fix,
	overrideConfig: [
		{
			files: ['scripts/**/*.js', 'eslint.base.mjs'],
			...js.configs.recommended,
		},
		{
			files: ['scripts/**/*.js'],
			plugins: {
				'@stylistic': stylistic,
				'simple-import-sort': simpleImportSort,
			},
			languageOptions: {
				ecmaVersion: 'latest',
				sourceType: 'commonjs',
				globals: globals.node,
			},
			rules: {
				...createBaseRules({ restrictBareNodeBuiltins: false }),
				'no-restricted-syntax': [
					'error',
					...NODE_BUILTINS.map(name => ({
						selector: `CallExpression[callee.name='require'][arguments.0.type='Literal'][arguments.0.value='${name}']`,
						message: 'Use the "node:" protocol for Node.js built-in modules.',
					})),
				],
			},
		},
		{
			files: ['eslint.base.mjs'],
			plugins: {
				'@stylistic': stylistic,
				'simple-import-sort': simpleImportSort,
			},
			languageOptions: {
				ecmaVersion: 'latest',
				sourceType: 'module',
				globals: globals.nodeBuiltin,
			},
			rules: createBaseRules(),
		},
	],
});

const results = await eslint.lintFiles(['scripts/**/*.js', 'eslint.base.mjs']);

if (fix) {
	await ESLint.outputFixes(results);
}

const formatter = await eslint.loadFormatter('stylish');
const output = await formatter.format(results);
if (output) {
	process.stdout.write(output);
}

const hasIssues = results.some(result => result.errorCount > 0 || result.warningCount > 0 || result.fatalErrorCount > 0);
if (hasIssues) {
	process.exitCode = 1;
}
