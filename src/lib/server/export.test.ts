import { describe, expect, it } from 'vitest';
import { smallStudy } from '../../../tests/fixtures';
import { countsCsv, csvCell, inventoryCsv, inventoryGeoJson, toCsv } from './export';

describe('CSV', () => {
	it('quotes and guards cells', () => {
		expect(csvCell('plain')).toBe('plain');
		expect(csvCell('a,b')).toBe('"a,b"');
		expect(csvCell('say "hi"')).toBe('"say ""hi"""');
		expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
		expect(csvCell('-5')).toBe("'-5");
		expect(csvCell(-5)).toBe('-5');
		expect(csvCell(null)).toBe('');
		expect(csvCell(Number.NaN)).toBe('');
		expect(toCsv(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
	});

	it('writes one row per counted facility per sweep, in time order, without names', () => {
		const b = smallStudy();
		const csv = countsCsv(b);
		const lines = csv.trim().split('\r\n');
		expect(lines[0]).toBe(
			'period,sweep_id,local_date,local_time,starts_at_utc,facility_id,label,kind,street,spaces,occupied,occupancy'
		);
		// 15 counts minus one cleared.
		expect(lines).toHaveLength(15);
		expect(lines[1]).toContain('Before');
		expect(lines[1]).toContain('2026-06-06,10:00');
		expect(csv).not.toContain('Ana');
		expect(csv).toContain(',10,12,1.2');
	});

	it('lists the inventory', () => {
		const csv = inventoryCsv(smallStudy());
		expect(csv.split('\r\n')[0]).toContain('facility_id,kind,label');
		expect(csv).toContain('City lot');
	});
});

describe('GeoJSON', () => {
	it('carries licence and attribution with the features', () => {
		const b = smallStudy();
		b.study.area = {
			type: 'Polygon',
			coordinates: [
				[
					[0, 0],
					[1, 0],
					[1, 1],
					[0, 0]
				]
			]
		};
		const fc = inventoryGeoJson(b, 'https://curbtally.example');
		expect(fc.license).toBe('CC-BY-4.0');
		expect(fc.source).toBe('https://curbtally.example/s/test-study');
		expect(fc.features).toHaveLength(5);
		expect(fc.features[0].id).toBe('study-area');
		expect(fc.features[1].properties).toMatchObject({ kind: 'curb', spaces: 10 });
	});
});
