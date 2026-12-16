import { describe, expect, it } from 'vitest';
import {
	bboxOf,
	closeRing,
	distanceM,
	estimateCurbSpaces,
	estimateLotSpaces,
	fitProjection,
	geometryPositions,
	lineLengthM,
	lineMidpoint,
	mercator,
	pointInPolygon,
	polygonAreaM2,
	polygonCentroid
} from './geo';
import type { Polygon } from './types';

const square: Polygon = {
	type: 'Polygon',
	coordinates: [
		[
			[0, 0],
			[0.001, 0],
			[0.001, 0.001],
			[0, 0.001],
			[0, 0]
		]
	]
};

describe('geo', () => {
	it('measures distances on the sphere', () => {
		expect(distanceM([0, 0], [0, 1])).toBeCloseTo(111195, -1);
		expect(
			lineLengthM([
				[0, 0],
				[0, 0.0005],
				[0, 0.001]
			])
		).toBeCloseTo(111.2, 0);
	});

	it('measures polygon areas', () => {
		expect(polygonAreaM2(square)).toBeGreaterThan(12300);
		expect(polygonAreaM2(square)).toBeLessThan(12400);
		const withHole: Polygon = {
			type: 'Polygon',
			coordinates: [square.coordinates[0], square.coordinates[0]]
		};
		expect(polygonAreaM2(withHole)).toBe(0);
	});

	it('estimates whole stalls along a curb', () => {
		expect(estimateCurbSpaces(61, 6.1)).toBe(10);
		expect(estimateCurbSpaces(60.9, 6.1)).toBe(9);
		expect(estimateCurbSpaces(0)).toBe(0);
		expect(estimateCurbSpaces(10, 0)).toBe(0);
		expect(estimateLotSpaces(3000)).toBe(100);
		expect(estimateLotSpaces(-1)).toBe(0);
	});

	it('computes bounding boxes and midpoints', () => {
		expect(bboxOf([square, null])).toEqual([0, 0, 0.001, 0.001]);
		expect(bboxOf([])).toBeNull();
		const mid = lineMidpoint([
			[0, 0],
			[0.002, 0]
		]);
		expect(mid.point[0]).toBeCloseTo(0.001);
		expect(mid.angleDeg).toBeCloseTo(0);
		expect(
			lineMidpoint([
				[0, 0],
				[0, 0.002]
			]).angleDeg
		).toBeCloseTo(90);
		expect(geometryPositions(square)).toHaveLength(5);
	});

	it('finds centroids and contains points', () => {
		const [cx, cy] = polygonCentroid(square);
		expect(cx).toBeCloseTo(0.0005);
		expect(cy).toBeCloseTo(0.0005);
		expect(pointInPolygon([0.0005, 0.0005], square)).toBe(true);
		expect(pointInPolygon([0.002, 0.0005], square)).toBe(false);
	});

	it('projects to Web Mercator and fits a box', () => {
		expect(mercator([0, 0])).toEqual([0.5, 0.5]);
		const { project, metresPerUnit } = fitProjection([0, 0, 0.001, 0.001], 200, 100, 10);
		const [x0, y0] = project([0, 0]);
		const [x1, y1] = project([0.001, 0.001]);
		expect(x0).toBeGreaterThanOrEqual(10);
		expect(x1).toBeLessThanOrEqual(190);
		expect(y1).toBeLessThan(y0);
		expect(y0 - y1).toBeCloseTo(80, 0);
		expect(metresPerUnit).toBeGreaterThan(1);
	});

	it('closes rings and drops repeated vertices', () => {
		expect(
			closeRing([
				[0, 0],
				[1, 0],
				[1, 0],
				[1, 1]
			])
		).toEqual([
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 0]
		]);
	});
});
