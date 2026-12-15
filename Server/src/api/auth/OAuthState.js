import { randomBytes } from 'node:crypto';

const STATE_TTL = 10 * 60 * 1000;

// Shared by all services: a state is single-use and only valid for the login it was created for
const pendingStates = new Map();

export function getRedirectURI (ctx, service) {
	return `${ctx.protocol}://${ctx.host}/auth/connect/${service}/callback`;
}

export function createState (service) {
	const now = Date.now();
	for (const [state, { expiresAt }] of pendingStates) {
		if (expiresAt <= now) pendingStates.delete(state);
	}

	const state = randomBytes(16).toString('hex');
	pendingStates.set(state, { service, expiresAt: now + STATE_TTL });

	return state;
}

export function consumeState (state, service) {
	const entry = pendingStates.get(state);
	pendingStates.delete(state);

	return entry !== undefined && entry.service === service && entry.expiresAt > Date.now();
}
