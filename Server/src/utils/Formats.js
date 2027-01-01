import Config from '#utils/Config.js';

const words = { day: 'numeric', month: 'short', year: 'numeric' };
const numbers = { day: '2-digit', month: '2-digit', year: 'numeric' };
const ofDay = (locale, parts) => new Intl.DateTimeFormat(locale, { ...parts, timeZone: 'UTC' });

// The same as in Client/src/formats.js
const DATES = {
	'D MMM YYYY': ofDay('en-GB', words),
	'MMM D, YYYY': ofDay('en-US', words),
	'DD/MM/YYYY': ofDay('en-GB', numbers),
	'MM/DD/YYYY': ofDay('en-US', numbers),
	'DD.MM.YYYY': ofDay('de-DE', numbers),
	'YYYY-MM-DD': ofDay('sv-SE', numbers),
};
const CLOCKS = {
	'24h': new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }),
	'12h': new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }),
};
export const DATE_FORMATS = Object.keys(DATES);
export const CLOCK_FORMATS = Object.keys(CLOCKS);

// A day as YYYY-MM-DD in the chosen format. A hand-edited config may name one that does not exist.
export const formatDay = day => (DATES[Config.data.formats.date] ?? DATES['D MMM YYYY']).format(new Date(day));

// Many fonts lack the narrow space before AM and PM
export const formatTime = date => (CLOCKS[Config.data.formats.clock] ?? CLOCKS['24h']).format(new Date(date)).replace(/\s/g, ' ');
