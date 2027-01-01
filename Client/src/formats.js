import { reactive } from 'vue';

// What the user chose, as the server last sent it
export const formats = reactive({ date: 'D MMM YYYY', clock: '24h', week_start: 1 });

const words = { day: 'numeric', month: 'short', year: 'numeric' };
const numbers = { day: '2-digit', month: '2-digit', year: 'numeric' };
const ofDay = (locale, parts) => new Intl.DateTimeFormat(locale, { ...parts, timeZone: 'UTC' });

// The same as in Server/src/utils/Formats.js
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
const headingParts = { weekday: 'long', day: 'numeric', month: 'long' };
const HEADINGS = { dayFirst: new Intl.DateTimeFormat('en-GB', headingParts), monthFirst: new Intl.DateTimeFormat('en-US', headingParts) };

// A day as YYYY-MM-DD
export const formatDay = day => (DATES[formats.date] ?? DATES['D MMM YYYY']).format(new Date(day));
// The day of a moment, in the time zone of the browser
export const formatDate = date => formatDay(new Date(date).toLocaleDateString('sv-SE'));
export const formatTime = date => (CLOCKS[formats.clock] ?? CLOCKS['24h']).format(new Date(date)).replace(/\s/g, ' ');
// "Friday 1 January" or "Friday, January 1"
export const formatHeading = date => HEADINGS[formats.date.startsWith('M') ? 'monthFirst' : 'dayFirst'].format(date);

const TYPED = { 'D MMM YYYY': 'DD/MM/YYYY', 'MMM D, YYYY': 'MM/DD/YYYY' };
// The chosen format in numbers, since nobody types the name of a month
export const typedFormat = () => TYPED[formats.date] ?? formats.date;

export const dateOptions = Object.entries(DATES).map(([value, format]) => ({ value, title: format.format(new Date('2016-03-14')) }));
export const clockOptions = [{ title: '24 hours (21:45)', value: '24h' }, { title: '12 hours (9:45 PM)', value: '12h' }];
export const weekOptions = [{ title: 'Monday', value: 1 }, { title: 'Sunday', value: 0 }, { title: 'Saturday', value: 6 }];
