import { URL } from 'node:url';

// Takes the plain Node request, since Socket.io handshakes never reach Koa.
// Requests without either header do not come from a browser page (curl, scripts, OBS plugins).
export function isCrossOrigin({ headers }) {
	const site = headers['sec-fetch-site'];
	if (site) return site !== 'same-origin' && site !== 'none';

	const { origin } = headers;
	if (!origin) return false;
	if (!/^https?:\/\//.test(origin)) return true;

	const host = (headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim();
	try {
		const { protocol, host: originHost } = new URL(origin);
		// Parsed with the page's protocol, so an explicit default port still matches
		return new URL(`${protocol}//${host}`).host !== originHost;
	} catch {
		return true;
	}
}
