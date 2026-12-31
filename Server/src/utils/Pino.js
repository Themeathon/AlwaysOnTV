import process from 'node:process';

import pino from 'pino';
import pretty from 'pino-pretty';

const isSilent = process.env.NODE_ENV === 'test' || process.env.AOTV_LOG_SILENT === '1';

// Errors from got carry the whole request, tokens included. Only plain values are logged, and causes as message and stack.
function serializeError(error) {
	const serialized = pino.stdSerializers.err(error);
	if (serialized === error) return error;

	return {
		...Object.fromEntries(Object.entries(serialized).filter(([, value]) => typeof value !== 'object')),
		aggregateErrors: Array.isArray(error.errors) ? error.errors.map(item => item?.message ?? String(item)) : undefined,
	};
}

function createLogger() {
	// TODO: Log rotation (rotate every day into files)
	const streams = [
		{
			// Console output
			level: 'info',
			stream: pretty({
				customPrettifiers: {
					time: timestamp => `[${Temporal.Now.plainDateISO()} ${timestamp}]`,
				},
			}),
		},
		{
			// Console output
			level: 'error',
			stream: pretty({
				customPrettifiers: {
					time: timestamp => `[${Temporal.Now.plainDateISO()} ${timestamp}]`,
				},
			}),
		},
		{
			// File output
			level: 'info',
			stream: pretty({
				colorize: false,
				destination: './info.log',
				customPrettifiers: {
					time: timestamp => `[${Temporal.Now.plainDateISO()} ${timestamp}]`,
				},
			}),
		},
		{
			// File output
			level: 'error',
			stream: pretty({
				colorize: false,
				destination: './error.log',
				customPrettifiers: {
					time: timestamp => `[${Temporal.Now.plainDateISO()} ${timestamp}]`,
				},
			}),
		},
	];

	return pino(
		{
			level: 'info',
			serializers: { err: serializeError, error: serializeError },
		},
		pino.multistream(streams, {
			dedupe: true,
		}),
	);
}

export default isSilent ? pino({ level: 'silent' }) : createLogger();
