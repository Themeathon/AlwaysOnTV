export const NODE_BUILTINS = [
	'assert',
	'buffer',
	'child_process',
	'crypto',
	'events',
	'fs',
	'fs/promises',
	'http',
	'https',
	'os',
	'path',
	'process',
	'stream',
	'stream/promises',
	'test',
	'timers',
	'url',
	'util',
];

export function createBaseRules({ internalPattern = null, restrictBareNodeBuiltins = true } = {}) {
	const rules = {
		'@stylistic/indent': ['error', 'tab'],
		'@stylistic/quotes': ['error', 'single', { avoidEscape: true }],
		'@stylistic/quote-props': ['error', 'consistent-as-needed'],
		'@stylistic/semi': ['error', 'always'],
		'@stylistic/comma-dangle': ['error', 'always-multiline'],
		'@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: true }],
		'@stylistic/space-before-function-paren': ['error', { anonymous: 'never', named: 'never', asyncArrow: 'always' }],
		'@stylistic/space-before-blocks': ['error', 'always'],
		'@stylistic/keyword-spacing': ['error', { before: true, after: true }],
		'@stylistic/space-infix-ops': 'error',
		'@stylistic/comma-spacing': ['error', { before: false, after: true }],
		'@stylistic/key-spacing': ['error', { beforeColon: false, afterColon: true }],
		'@stylistic/object-curly-spacing': ['error', 'always'],
		'@stylistic/array-bracket-spacing': ['error', 'never'],
		'@stylistic/arrow-spacing': ['error', { before: true, after: true }],
		'@stylistic/arrow-parens': ['error', 'as-needed'],
		'@stylistic/eol-last': ['error', 'always'],
		'@stylistic/no-trailing-spaces': 'error',
		'@stylistic/no-multiple-empty-lines': ['error', { max: 1, maxEOF: 0 }],
		'@stylistic/spaced-comment': ['error', 'always', { markers: ['/'] }],
		'prefer-const': 'error',
		'no-var': 'error',
		'eqeqeq': ['error', 'always', { null: 'ignore' }],
		'curly': ['error', 'multi-line'],
		'no-else-return': 'error',
		'no-lonely-if': 'error',
		'no-unneeded-ternary': 'error',
		'prefer-template': 'error',
		'object-shorthand': ['error', 'always'],
		'no-shadow': 'error',
		'no-throw-literal': 'error',
		'no-promise-executor-return': 'error',
		'no-duplicate-imports': 'error',
		'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
		'simple-import-sort/exports': 'error',
		'simple-import-sort/imports': [
			'error',
			{
				groups: internalPattern
					? [['^node:'], ['^@?\\w'], [internalPattern], ['^\\.']]
					: [['^node:'], ['^@?\\w'], ['^\\.']],
			},
		],
	};

	if (restrictBareNodeBuiltins) {
		rules['no-restricted-imports'] = [
			'error',
			{
				paths: NODE_BUILTINS.map(name => ({
					name,
					message: 'Use the "node:" protocol for Node.js built-in modules.',
				})),
			},
		];
	}

	return rules;
}
