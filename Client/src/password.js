// The server accepts this cookie for links and redirects, where no Authorization header can be sent
const MAX_AGE = 360 * 24 * 60 * 60;

export function getPassword() {
	const cookie = document.cookie.split('; ').find(entry => entry.startsWith('password='));
	return cookie ? decodeURIComponent(cookie.slice('password='.length)) : '';
}

export function savePassword(password) {
	document.cookie = `password=${encodeURIComponent(password)}; path=/; max-age=${MAX_AGE}; SameSite=Lax`;
}
