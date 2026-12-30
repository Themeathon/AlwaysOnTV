import { describe, expect, it } from 'vitest';

import { formatClock, formatLong } from '@/duration';

describe('formatClock', () => {
	it('formats zero, negative, and invalid values as 00:00:00', () => {
		expect(formatClock(0)).toBe('00:00:00');
		expect(formatClock(-1)).toBe('00:00:00');
		expect(formatClock(-500)).toBe('00:00:00');
		expect(formatClock(NaN)).toBe('00:00:00');
		expect(formatClock(null)).toBe('00:00:00');
		expect(formatClock(undefined)).toBe('00:00:00');
		expect(formatClock('')).toBe('00:00:00');
		expect(formatClock('abc')).toBe('00:00:00');
	});

	it('handles numeric strings and floors fractional seconds', () => {
		expect(formatClock('45')).toBe('00:00:45');
		expect(formatClock('3725')).toBe('01:02:05');
		expect(formatClock(59.9)).toBe('00:00:59');
	});

	it('formats sub-minute, minute, and multi-hour durations', () => {
		expect(formatClock(5)).toBe('00:00:05');
		expect(formatClock(59)).toBe('00:00:59');
		expect(formatClock(60)).toBe('00:01:00');
		expect(formatClock(125)).toBe('00:02:05');
		expect(formatClock(3725)).toBe('01:02:05');
		expect(formatClock(86399)).toBe('23:59:59');
	});

	it('keeps counting hours past 24 hours', () => {
		expect(formatClock(86400)).toBe('24:00:00');
		expect(formatClock(93784)).toBe('26:03:04');
		expect(formatClock(360000)).toBe('100:00:00');
	});
});

describe('formatLong', () => {
	it('formats zero, negative, and invalid values as 0 hours, 0 minutes, 0 seconds', () => {
		expect(formatLong(0)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong(-10)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong(-90000)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong(NaN)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong(null)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong(undefined)).toBe('0 hours, 0 minutes, 0 seconds');
		expect(formatLong('invalid')).toBe('0 hours, 0 minutes, 0 seconds');
	});

	it('handles numeric strings', () => {
		expect(formatLong('3725')).toBe('1 hours, 2 minutes, 5 seconds');
		expect(formatLong('93784')).toBe('1 days, 2 hours, 3 minutes, 4 seconds');
	});

	it('omits days below 86400 seconds', () => {
		expect(formatLong(42)).toBe('0 hours, 0 minutes, 42 seconds');
		expect(formatLong(3725)).toBe('1 hours, 2 minutes, 5 seconds');
		expect(formatLong(86399)).toBe('23 hours, 59 minutes, 59 seconds');
	});

	it('includes days starting at 86400 seconds', () => {
		expect(formatLong(86400)).toBe('1 days, 0 hours, 0 minutes, 0 seconds');
		expect(formatLong(93784)).toBe('1 days, 2 hours, 3 minutes, 4 seconds');
		expect(formatLong(259265)).toBe('3 days, 0 hours, 1 minutes, 5 seconds');
	});
});
