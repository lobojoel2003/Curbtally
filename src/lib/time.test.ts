import { describe, expect, it } from 'vitest';
import {
	clockLabel,
	durationLabel,
	formatDate,
	formatTime,
	isValidTimeZone,
	localDateKey,
	localTimeKey,
	minutesOfDay,
	timeZones,
	zoneOffsetMs,
	zonedParts,
	zonedToUtc
} from './time';

describe('time zones', () => {
	it('converts local wall time to UTC across daylight saving', () => {
		expect(zonedToUtc('2026-06-06', '10:00', 'America/Chicago').toISOString()).toBe(
			'2026-06-06T15:00:00.000Z'
		);
		expect(zonedToUtc('2026-01-10', '10:00', 'America/Chicago').toISOString()).toBe(
			'2026-01-10T16:00:00.000Z'
		);
		expect(zonedToUtc('2026-06-06', '10:00', 'Europe/Berlin').toISOString()).toBe(
			'2026-06-06T08:00:00.000Z'
		);
		expect(zonedToUtc('2026-06-06', '08:30', 'UTC').toISOString()).toBe('2026-06-06T08:30:00.000Z');
	});

	it('handles the spring-forward gap and the repeated autumn hour', () => {
		// 02:30 does not exist on 8 March 2026 in Chicago; we land just after the jump.
		const gap = zonedToUtc('2026-03-08', '02:30', 'America/Chicago');
		expect(localTimeKey(gap, 'America/Chicago')).toBe('03:30');
		// 01:30 happens twice on 1 November 2026; we take the first (CDT).
		expect(zonedToUtc('2026-11-01', '01:30', 'America/Chicago').toISOString()).toBe(
			'2026-11-01T06:30:00.000Z'
		);
	});

	it('rejects malformed input', () => {
		expect(() => zonedToUtc('2026-6-6', '10:00', 'UTC')).toThrow();
		expect(() => zonedToUtc('2026-06-06', '10', 'UTC')).toThrow();
	});

	it('reads instants in the study zone', () => {
		const iso = '2026-06-07T03:30:00.000Z';
		expect(localDateKey(iso, 'America/Chicago')).toBe('2026-06-06');
		expect(localTimeKey(iso, 'America/Chicago')).toBe('22:30');
		expect(minutesOfDay(iso, 'America/Chicago')).toBe(22 * 60 + 30);
		expect(zonedParts(iso, 'America/Chicago').weekday).toBe(6);
		expect(zoneOffsetMs(new Date(iso), 'America/Chicago')).toBe(-5 * 3600_000);
		expect(formatTime(iso, 'America/Chicago')).toBe('10:30 PM');
		expect(formatDate(iso, 'America/Chicago')).toBe('Sat, Jun 6, 2026');
	});

	it('validates zone names', () => {
		expect(isValidTimeZone('America/Chicago')).toBe(true);
		expect(isValidTimeZone('Mars/Olympus')).toBe(false);
		expect(isValidTimeZone('')).toBe(false);
		expect(timeZones()).toContain('UTC');
	});

	it('labels clocks and durations', () => {
		expect(clockLabel(0)).toBe('12:00 AM');
		expect(clockLabel(12 * 60)).toBe('12:00 PM');
		expect(clockLabel(13 * 60 + 5)).toBe('1:05 PM');
		expect(durationLabel(null)).toBe('No limit');
		expect(durationLabel(30)).toBe('30 min');
		expect(durationLabel(120)).toBe('2 hr');
		expect(durationLabel(90)).toBe('1 hr 30 min');
	});
});
