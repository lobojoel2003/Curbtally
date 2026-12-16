import { describe, expect, it } from 'vitest';
import { smallStudy } from '../../tests/fixtures';
import {
	analyze,
	comparePeriods,
	groupOf,
	indexCounts,
	limitOf,
	pct,
	plural,
	points,
	pointsBetween,
	rate
} from './analysis';

describe('sweep statistics', () => {
	const b = smallStudy();
	const a = analyze(b);
	const stat = (id: string) => a.sweeps.find((s) => s.sweep.id === id)!;

	it('counts supply from facilities with legal spaces only', () => {
		expect(a.supply).toBe(40);
		expect(a.facilities).toBe(3);
	});

	it('computes occupancy and coverage for a full sweep', () => {
		const s = stat(b.s10.id);
		expect(s.occupied).toBe(12);
		expect(s.supply).toBe(40);
		expect(s.occupancy).toBeCloseTo(0.3);
		expect(s.coverage).toBe(1);
		expect(s.available).toBe(28);
		expect(s.atTarget).toBe(0);
	});

	it('adds up empty spaces face by face so an overfull block hides nothing', () => {
		const s = stat(b.s12.id);
		expect(s.occupied).toBe(25);
		expect(s.occupancy).toBeCloseTo(0.625);
		// 10 - 12 clips to 0, plus 5 on Oak St and 12 in the lot.
		expect(s.available).toBe(17);
		expect(s.atTarget).toBe(1);
	});

	it('breaks occupancy down by type and time limit', () => {
		const s = stat(b.s12.id);
		expect(s.groups.curb).toMatchObject({ supply: 20, occupied: 17 });
		expect(s.groups.curb?.occupancy).toBeCloseTo(0.85);
		expect(s.groups['lot-public']?.occupancy).toBeCloseTo(0.4);
		expect(s.limits.short).toMatchObject({ supply: 10, occupied: 12 });
		expect(s.limits.none).toMatchObject({ supply: 30, occupied: 13 });
	});

	it('treats cleared counts as not counted', () => {
		const s = stat(b.partial.id);
		expect(s.counted).toBe(1);
		expect(s.coverage).toBeCloseTo(0.25);
		expect(s.occupancy).toBe(1);
	});

	it('orders sweeps by start time', () => {
		const starts = a.sweeps.map((s) => s.sweep.startsAt);
		expect([...starts].sort()).toEqual(starts);
	});
});

describe('period summaries', () => {
	const b = smallStudy();
	const a = analyze(b);
	const before = a.periods.find((p) => p.period.id === b.before.id)!;
	const after = a.periods.find((p) => p.period.id === b.after.id)!;

	it('orders periods by position', () => {
		expect(a.periods.map((p) => p.period.name)).toEqual(['Before', 'After']);
	});

	it('picks the peak among sweeps with enough coverage', () => {
		expect(before.peak?.sweep.id).toBe(b.s12.id);
		expect(before.peakPartial).toBe(false);
		expect(before.complete.map((s) => s.sweep.id)).toEqual([b.s10.id, b.s12.id]);
	});

	it('averages complete sweeps weighted by supply', () => {
		expect(before.average).toBeCloseTo(37 / 80);
		expect(before.sweepsOverTarget).toBe(0);
	});

	it('builds a time-of-day profile in the study time zone', () => {
		expect(before.hourly.map((h) => h.minutes)).toEqual([600, 720]);
		expect(before.hourly[1].occupancy).toBeCloseTo(0.625);
		expect(before.days).toHaveLength(1);
		expect(before.days[0].date).toBe('2026-06-06');
		expect(before.days[0].points.map((p) => p.minutes)).toEqual([600, 720, 840]);
	});

	it('records each facility at the peak and at its highest', () => {
		expect(before.facilityAtPeak.get(b.main.id)).toBeCloseTo(1.2);
		expect(before.facilityAtPeak.get(b.cityLot.id)).toBeCloseTo(0.4);
		expect(before.facilityAtPeak.get(b.empty.id)).toBeNull();
		expect(before.facilityMax.get(b.main.id)).toBeCloseTo(1.2);
	});

	it('lists volunteers and counts entered', () => {
		expect(before.volunteers).toEqual(['Ana']);
		expect(before.countsEntered).toBe(8);
	});

	it('falls back to partial sweeps when none is complete, and says so', () => {
		const partialOnly = analyze({
			...b,
			counts: b.counts.filter((c) => c.sweepId === b.partial.id)
		});
		const p = partialOnly.periods.find((x) => x.period.id === b.before.id)!;
		expect(p.peak?.sweep.id).toBe(b.partial.id);
		expect(p.peakPartial).toBe(true);
	});

	it('handles a period with no counts', () => {
		const none = analyze({ ...b, counts: [] });
		expect(none.periods[0].peak).toBeNull();
		expect(none.periods[0].average).toBeNull();
		expect(none.periods[0].hourly).toEqual([]);
	});

	it('compares two periods', () => {
		const cmp = comparePeriods(before, after, b.facilities);
		expect(cmp.peakDelta).toBeCloseTo(0.075);
		expect(cmp.averageDelta).toBeCloseTo(0.1);
		expect(cmp.hourly).toEqual([
			{ minutes: 600, before: 0.3, after: 0.425, delta: expect.closeTo(0.125) },
			{ minutes: 720, before: 0.625, after: 0.7, delta: expect.closeTo(0.075) }
		]);
		const lot = cmp.facilities.find((c) => c.facility.id === b.cityLot.id)!;
		expect(lot.delta).toBeCloseTo(0.4);
		expect(cmp.facilities.some((c) => c.facility.id === b.empty.id)).toBe(false);
	});
});

describe('helpers', () => {
	it('classifies facilities', () => {
		const b = smallStudy();
		expect(groupOf(b.main)).toBe('curb');
		expect(groupOf(b.cityLot)).toBe('lot-public');
		expect(groupOf({ kind: 'lot', access: 'private' })).toBe('lot-private');
		expect(limitOf({ timeLimitMinutes: 120 })).toBe('short');
		expect(limitOf({ timeLimitMinutes: 180 })).toBe('long');
		expect(limitOf({ timeLimitMinutes: null })).toBe('none');
	});

	it('indexes counts and skips tombstones', () => {
		const b = smallStudy();
		const idx = indexCounts(b.counts);
		expect(idx.get(b.partial.id)?.has(b.side.id)).toBe(false);
		expect(idx.get(b.s12.id)?.get(b.main.id)).toBe(12);
	});

	it('formats numbers for people', () => {
		expect(rate(5, 10)).toBe(0.5);
		expect(rate(5, 0)).toBeNull();
		expect(rate(null, 10)).toBeNull();
		expect(pct(0.784)).toBe('78%');
		expect(pct(null)).toBe('–');
		expect(points(0.091)).toBe('+9 points');
		expect(points(-0.01)).toBe('−1 point');
		expect(points(0)).toBe('±0 points');
		expect(plural(1, 'space')).toBe('1 space');
		expect(plural(1200, 'space')).toBe('1,200 spaces');
	});
});

describe('pointsBetween', () => {
	it('subtracts the rounded percentages people read', () => {
		expect(pointsBetween(0.625, 0.7)).toBeCloseTo(0.07);
		expect(points(pointsBetween(0.625, 0.7))).toBe('+7 points');
		expect(pointsBetween(0.5, 0.5)).toBe(0);
	});
});
