import { describe, expect, it } from 'vitest';
import { smallStudy } from '../../tests/fixtures';
import { analyze } from './analysis';
import { comparisonFindings, facilityRateIn, inventorySentence, periodFindings } from './findings';

describe('findings', () => {
	const b = smallStudy();
	const a = analyze(b);
	const before = a.periods[0];
	const after = a.periods[1];

	it('describes the inventory', () => {
		expect(inventorySentence(a, b.facilities)).toBe(
			'The study area has 40 parking spaces: 20 on-street on 2 block faces and 20 in 1 off-street lot.'
		);
	});

	it('reports the peak with its local time and empty spaces', () => {
		const lines = periodFindings(b.study, a, before, b.facilities);
		expect(lines[0]).toBe(
			'Occupancy peaked at 63% at 12:00 PM on Sat, Jun 6, 2026, when 17 spaces were still empty.'
		);
		expect(lines.join(' ')).toContain(
			'1 of 3 counted block faces and lots were at or above the 85% target'
		);
		expect(lines.join(' ')).toContain(
			'On-street spaces were 85% full at the peak while public lots were 40% full'
		);
		expect(lines.join(' ')).toContain('never reached the 85% target');
	});

	it('says plainly when there are no counts', () => {
		const empty = analyze({ ...b, counts: [] });
		expect(periodFindings(b.study, empty, empty.periods[0], b.facilities)).toEqual([
			'No counts have been entered for Before yet.'
		]);
	});

	it('summarises a before and after comparison', () => {
		const lines = comparisonFindings(before, after, b.facilities, a.target);
		expect(lines[0]).toBe('Peak occupancy rose from 63% (Before) to 70% (After), +7 points.');
		expect(lines.join(' ')).toContain('went from 1 to 0');
		expect(lines.join(' ')).toContain('The largest change was City lot: 40% to 80% at the peak.');
	});

	it('looks up one facility in one sweep', () => {
		expect(facilityRateIn(a, b.s12.id, b.side)).toBeCloseTo(0.5);
		expect(facilityRateIn(a, null, b.side)).toBeNull();
	});
});
