import { describe, expect, it } from 'vitest';
import { parseImport, parseTimeLimit } from './import';

const line = [
	[-93.6155, 42.0255],
	[-93.6135, 42.0255]
];

describe('GeoJSON import', () => {
	it('reads common property names and both geometry kinds', () => {
		const res = parseImport({
			type: 'FeatureCollection',
			features: [
				{
					type: 'Feature',
					geometry: { type: 'LineString', coordinates: line },
					properties: {
						Street_Name: 'Main St',
						SIDE: 'north',
						Capacity: '12',
						time_limit: '2 hr',
						fee: 'metered',
						Zone: 'A'
					}
				},
				{
					type: 'Feature',
					geometry: {
						type: 'MultiPolygon',
						coordinates: [
							[
								[
									[-93.615, 42.025],
									[-93.614, 42.025],
									[-93.614, 42.0245],
									[-93.615, 42.025]
								]
							]
						]
					},
					properties: { name: 'City lot', stalls: 80, access: 'public', operator: 'City' }
				}
			]
		});
		expect(res.skipped).toEqual([]);
		expect(res.facilities[0]).toMatchObject({
			kind: 'curb',
			street: 'Main St',
			side: 'N',
			spaces: 12,
			timeLimitMinutes: 120,
			pricing: 'paid',
			route: 'A',
			label: 'Main St (N side)'
		});
		expect(res.facilities[1]).toMatchObject({
			kind: 'lot',
			label: 'City lot',
			spaces: 80,
			owner: 'City',
			access: 'public'
		});
	});

	it('estimates spaces when the data has none', () => {
		const res = parseImport(
			{
				type: 'FeatureCollection',
				features: [
					{ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: null }
				]
			},
			6.1
		);
		// About 165 m of curb.
		expect(res.facilities[0].spaces).toBe(27);
		expect(res.facilities[0].label).toBe('Block face 1');
	});

	it('skips what it cannot use and says why', () => {
		const res = parseImport({
			type: 'FeatureCollection',
			features: [
				{ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} },
				{
					type: 'Feature',
					geometry: { type: 'LineString', coordinates: line },
					properties: { spaces: 2, accessible: 5 }
				}
			]
		});
		expect(res.facilities).toHaveLength(0);
		expect(res.skipped.map((s) => s.index)).toEqual([0, 1]);
		expect(res.skipped[0].reason).toContain('Point');
		expect(parseImport({ type: 'Feature' }).skipped[0].reason).toContain('FeatureCollection');
	});

	it('caps the number of features read', () => {
		const features = Array.from({ length: 3 }, () => ({
			type: 'Feature',
			geometry: { type: 'LineString', coordinates: line },
			properties: {}
		}));
		const res = parseImport({ type: 'FeatureCollection', features }, 6.1, 2);
		expect(res.facilities).toHaveLength(2);
		expect(res.skipped.at(-1)?.reason).toContain('first 2');
	});

	it('parses time limits written many ways', () => {
		expect(parseTimeLimit('2 hr')).toBe(120);
		expect(parseTimeLimit('90 min')).toBe(90);
		expect(parseTimeLimit('1h 30m')).toBe(90);
		expect(parseTimeLimit(45)).toBe(45);
		expect(parseTimeLimit('none')).toBeNull();
		expect(parseTimeLimit('')).toBeNull();
		expect(parseTimeLimit('soon')).toBeNull();
	});
});
