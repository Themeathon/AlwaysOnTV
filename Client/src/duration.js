// Replaces luxon's Duration formatting. Plain arithmetic instead of Temporal, since older browsers
// such as the one built into OBS (custom docks) have no Temporal yet.
const pad = number => String(number).padStart(2, '0');

const split = totalSeconds => {
	const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));

	return {
		days: Math.floor(seconds / 86400),
		hours: Math.floor(seconds % 86400 / 3600),
		minutes: Math.floor(seconds % 3600 / 60),
		seconds: seconds % 60,
	};
};

const count = (number, unit) => `${number} ${unit}${number === 1 ? '' : 's'}`;

// 3725 → "1:02:05", 245 → "4:05", like the stream info; hours keep counting past a day
export const formatClock = totalSeconds => {
	const { days, hours, minutes, seconds } = split(totalSeconds);
	const allHours = days * 24 + hours;
	return `${allHours ? `${allHours}:${pad(minutes)}` : minutes}:${pad(seconds)}`;
};

// 93784 → "1 day, 2 hours, 3 minutes, 4 seconds"; the day part only from one day on
export const formatLong = totalSeconds => {
	const { days, hours, minutes, seconds } = split(totalSeconds);
	const time = `${count(hours, 'hour')}, ${count(minutes, 'minute')}, ${count(seconds, 'second')}`;
	return days >= 1 ? `${count(days, 'day')}, ${time}` : time;
};
