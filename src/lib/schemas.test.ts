import { describe, expect, it } from 'vitest';
import {
	countBatchSchema,
	createStudySchema,
	describeIssues,
	facilitySchema,
	sweepBatchSchema,
	updateStudySchema
} from './schemas';

const line = {
	type: 'LineString',
	coordinates: [
		[-93.6, 42.0],
		[-93.59, 42.0]
	]
};
const ring = [
	[-93.6, 42],
	[-93.59, 42],
	[-93.59, 42.01],
	[-93.6, 42]
];

describe('schemas', () => {
	it('fills study defaults and checks the time zone', () => {
		expect(
			createStudySchema.parse({ name: ' Downtown ', place: 'Ames', timezone: 'America/Chicago' })
		).toEqual({
			name: 'Downtown',
			place: 'Ames',
			organization: '',
			description: '',
			timezone: 'America/Chicago'
		});
		expect(
			createStudySchema.safeParse({ name: 'x', place: 'y', timezone: 'Nowhere/Land' }).success
		).toBe(false);
		expect(createStudySchema.safeParse({ name: '', place: 'y', timezone: 'UTC' }).success).toBe(
			false
		);
	});

	it('keeps study settings in range', () => {
		expect(updateStudySchema.safeParse({ targetOccupancy: 0.85 }).success).toBe(true);
		expect(updateStudySchema.safeParse({ targetOccupancy: 1.2 }).success).toBe(false);
		expect(updateStudySchema.safeParse({ stallLengthM: 2 }).success).toBe(false);
	});

	it('accepts a curb drawn as a line and a lot drawn as a polygon', () => {
		const curb = facilitySchema.parse({ kind: 'curb', label: 'Main', geom: line, spaces: 8 });
		expect(curb).toMatchObject({
			pricing: 'free',
			access: 'public',
			timeLimitMinutes: null,
			accessibleSpaces: 0
		});
		expect(
			facilitySchema.safeParse({
				kind: 'lot',
				label: 'Lot',
				geom: { type: 'Polygon', coordinates: [ring] },
				spaces: 8
			}).success
		).toBe(true);
	});

	it('rejects shapes that do not match the kind', () => {
		const res = facilitySchema.safeParse({ kind: 'lot', label: 'Lot', geom: line, spaces: 8 });
		expect(res.success).toBe(false);
		if (!res.success)
			expect(describeIssues(res.error)).toContain('geom: Curbs are lines and lots are polygons');
	});

	it('rejects bad geometry and impossible numbers', () => {
		const open = {
			type: 'Polygon',
			coordinates: [
				[
					[0, 0],
					[1, 0],
					[1, 1],
					[0, 1]
				]
			]
		};
		expect(
			facilitySchema.safeParse({ kind: 'lot', label: 'L', geom: open, spaces: 1 }).success
		).toBe(false);
		const dot = {
			type: 'LineString',
			coordinates: [
				[0, 0],
				[0, 0]
			]
		};
		expect(
			facilitySchema.safeParse({ kind: 'curb', label: 'C', geom: dot, spaces: 1 }).success
		).toBe(false);
		expect(
			facilitySchema.safeParse({
				kind: 'curb',
				label: 'C',
				geom: line,
				spaces: 4,
				accessibleSpaces: 5
			}).success
		).toBe(false);
		expect(
			facilitySchema.safeParse({ kind: 'curb', label: 'C', geom: line, spaces: -1 }).success
		).toBe(false);
		expect(
			facilitySchema.safeParse({
				kind: 'curb',
				label: 'C',
				geom: {
					type: 'LineString',
					coordinates: [
						[200, 0],
						[0, 0]
					]
				},
				spaces: 1
			}).success
		).toBe(false);
	});

	it('validates sweep schedules', () => {
		const periodId = '3f2c1b44-6a43-4c8f-9e64-6a5d7c1a1b2c';
		expect(
			sweepBatchSchema.safeParse({ periodId, date: '2026-06-06', times: ['08:00', '23:59'] })
				.success
		).toBe(true);
		expect(
			sweepBatchSchema.safeParse({ periodId, date: '2026-06-06', times: ['24:00'] }).success
		).toBe(false);
		expect(
			sweepBatchSchema.safeParse({ periodId, date: '06/06/2026', times: ['08:00'] }).success
		).toBe(false);
	});

	it('accepts count batches including cleared counts', () => {
		const c = {
			sweepId: '3f2c1b44-6a43-4c8f-9e64-6a5d7c1a1b2c',
			facilityId: '9a9c3e1d-2f4b-4a43-8c7e-1d2e3f4a5b6c',
			occupied: null,
			countedAt: '2026-06-06T15:04:00.000Z'
		};
		expect(countBatchSchema.parse({ counts: [c] }).counts[0].counter).toBe('');
		expect(countBatchSchema.safeParse({ counts: [] }).success).toBe(false);
		expect(countBatchSchema.safeParse({ counts: [{ ...c, countedAt: 'yesterday' }] }).success).toBe(
			false
		);
		expect(countBatchSchema.safeParse({ counts: [{ ...c, occupied: 1.5 }] }).success).toBe(false);
	});
});
