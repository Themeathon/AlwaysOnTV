// The server accepts these cookies for links, redirects and media, where no Authorization header can be sent
const MAX_AGE = 360 * 24 * 60 * 60;

const saveCookie = (name, value) => {
	document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${MAX_AGE}; SameSite=Lax`;
};

// Set when this page was opened with a player link, and for as long as it stays open
export const playerKey = /^\/video\/?$/.test(window.location.pathname)
	? new URLSearchParams(window.location.search).get('key') ?? ''
	: '';

export const savePlayerKey = () => saveCookie('player_key', playerKey);

export function getPassword() {
	const cookie = document.cookie.split('; ').find(entry => entry.startsWith('password='));
	try {
		return cookie ? decodeURIComponent(cookie.slice('password='.length)) : '';
	} catch {
		// A cookie this app did not write; signing in again replaces it
		return '';
	}
}

export const savePassword = password => saveCookie('password', password);
