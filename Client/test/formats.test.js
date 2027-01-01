import { afterEach, describe, expect, it } from 'vitest';

import { dateOptions, formatDate, formatDay, formatHeading, formats, formatTime } from '@/formats';

const standard = { ...formats };
afterEach(() => Object.assign(formats, standard));

describe('formats', () => {
	it('writes a day in every format', () => {
		const all = dateOptions.map(({ value }) => {
			formats.date = value;
			return formatDay('2016-03-04');
		});
		expect(all).toEqual(['4 Mar 2016', 'Mar 4, 2016', '04/03/2016', '03/04/2016', '04.03.2016', '2016-03-04']);
		expect(dateOptions.map(({ title }) => title)).toEqual(['14 Mar 2016', 'Mar 14, 2016', '14/03/2016', '03/14/2016', '14.03.2016', '2016-03-14']);
	});

	it('takes the day of a moment from the time zone of the browser', () => {
		for (const hour of [0, 23]) expect(formatDate(new Date(2016, 2, 14, hour, 30).getTime())).toBe('14 Mar 2016');
	});

	it('writes the time with both clocks', () => {
		const times = () => [0, 9, 12, 21].map(hour => formatTime(new Date(2027, 0, 1, hour, 5)));
		expect(times()).toEqual(['00:05', '09:05', '12:05', '21:05']);
		formats.clock = '12h';
		expect(times()).toEqual(['12:05 AM', '9:05 AM', '12:05 PM', '9:05 PM']);
	});

	it('puts the month first in headings only where the date does', () => {
		const heading = () => formatHeading(new Date(2027, 0, 1));
		expect(heading()).toBe('Friday 1 January');
		formats.date = 'MM/DD/YYYY';
		expect(heading()).toBe('Friday, January 1');
	});
});
