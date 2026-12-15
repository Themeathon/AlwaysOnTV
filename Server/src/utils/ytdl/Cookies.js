import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';

import PlaybackHealth from '#utils/ytdl/PlaybackHealth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const COOKIES_PATH = path.resolve(__dirname, '..', '..', '..', 'cookies.txt');

let cached = { mtime: 0, cookies: [] };

function loadCookies () {
	let stat;
	try {
		stat = fs.statSync(COOKIES_PATH);
	}
	catch {
		cached = { mtime: 0, cookies: [] };
		return cached.cookies;
	}

	if (stat.mtimeMs === cached.mtime) return cached.cookies;

	const text = fs.readFileSync(COOKIES_PATH, 'utf8');
	const fixed = withTabs(text);

	// yt-dlp reads the file itself and only understands tabs, so repair it in place
	if (fixed !== text) {
		fs.writeFileSync(COOKIES_PATH, fixed, { mode: 0o600 });
		stat = fs.statSync(COOKIES_PATH);
	}

	const cookies = parseCookies(fixed);

	// New cookies deserve a fresh attempt before the bot-check banner comes back
	if (cached.mtime) PlaybackHealth.reset();

	cached = { mtime: stat.mtimeMs, cookies };
	return cookies;
}

// Editors often turn the tabs of a hand-edited cookies.txt into spaces. Cookie names and values
// contain no whitespace, so a line with 7 space-separated fields converts back safely.
function withTabs (text) {
	return text.split(/\r?\n/).map(line => {
		if (!line || line.includes('\t') || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) return line;

		const fields = line.trim().split(/\s+/);
		return fields.length === 7 ? fields.join('\t') : line;
	}).join('\n');
}

function parseCookies (text) {
	return text
		.split(/\r?\n/)
		.map(line => line.startsWith('#HttpOnly_') ? line.slice('#HttpOnly_'.length) : line)
		.filter(line => line && !line.startsWith('#'))
		.map(line => line.split('\t'))
		.filter(fields => fields.length >= 7)
		.map(([domain, , , secure, expires, name, value]) => ({
			domain: domain.replace(/^\./, ''),
			secure: secure === 'TRUE',
			expires: Number(expires),
			name,
			value,
		}));
}

export function hasCookies () {
	return loadCookies().length > 0;
}

export function withCookies (headers, url) {
	const cookie = getCookieHeader(url);
	return cookie ? { ...headers, cookie } : headers;
}

export function getCookieHeader (url) {
	const { hostname, protocol } = new URL(url);
	const now = Date.now() / 1000;

	return loadCookies()
		.filter(cookie => hostname === cookie.domain || hostname.endsWith(`.${cookie.domain}`))
		.filter(cookie => !cookie.secure || protocol === 'https:')
		.filter(cookie => !cookie.expires || cookie.expires > now)
		.map(cookie => `${cookie.name}=${cookie.value}`)
		.join('; ');
}

const isYouTube = cookie => cookie.domain === 'youtube.com' || cookie.domain.endsWith('.youtube.com');
const isExpired = (cookie, now) => cookie.expires > 0 && cookie.expires <= now;

// Login cookies yt-dlp needs; once these expire YouTube treats the requests as logged out
const AUTH_COOKIES = new Set(['SID', '__Secure-1PSID', '__Secure-3PSID', 'LOGIN_INFO']);

// Never returns cookie values: the web UI only gets names, domains and expiry
export function getCookieStatus () {
	const now = Date.now() / 1000;
	const cookies = loadCookies().filter(isYouTube);
	const auth = cookies.filter(cookie => AUTH_COOKIES.has(cookie.name));
	const expiries = auth.filter(cookie => cookie.expires > 0).map(cookie => cookie.expires);

	let state = 'valid';
	if (cookies.length === 0) state = 'missing';
	else if (auth.length === 0) state = 'logged_out';
	else if (auth.some(cookie => isExpired(cookie, now))) state = 'expired';

	return {
		state,
		file_exists: fs.existsSync(COOKIES_PATH),
		count: cookies.length,
		expires_at: expiries.length ? Math.min(...expiries) : null,
		cookies: cookies.map(cookie => ({
			domain: cookie.domain,
			name: cookie.name,
			expires: cookie.expires || null,
			expired: isExpired(cookie, now),
		})),
	};
}

export function writeCookies (text) {
	text = withTabs(text);
	const cookies = parseCookies(text);

	if (cookies.length === 0) throw new Error('No cookies found. Paste the whole cookies.txt in Netscape format.');
	if (!cookies.some(isYouTube)) throw new Error('No youtube.com cookies found. Export the cookies while youtube.com is open.');

	// yt-dlp refuses cookie files without this header line
	const header = '# Netscape HTTP Cookie File';
	const content = text.trimStart().startsWith(header) ? text : `${header}\n${text}`;

	fs.writeFileSync(COOKIES_PATH, content, { mode: 0o600 });
	fs.chmodSync(COOKIES_PATH, 0o600);
}

export function deleteCookies () {
	fs.rmSync(COOKIES_PATH, { force: true });
}
