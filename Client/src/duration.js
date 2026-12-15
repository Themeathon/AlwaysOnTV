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

// 3725 → "01:02:05"; hours keep counting past a day
export const formatClock = totalSeconds => {
	const { days, hours, minutes, seconds } = split(totalSeconds);
	return `${pad(days * 24 + hours)}:${pad(minutes)}:${pad(seconds)}`;
};

// 93784 → "1 days, 2 hours, 3 minutes, 4 seconds"; the day part only from one day on
export const formatLong = totalSeconds => {
	const { days, hours, minutes, seconds } = split(totalSeconds);
	const time = `${hours} hours, ${minutes} minutes, ${seconds} seconds`;
	return days >= 1 ? `${days} days, ${time}` : time;
};
