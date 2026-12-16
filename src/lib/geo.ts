import type { FacilityGeometry, Polygon, Position } from './types';

const EARTH_RADIUS_M = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance between two lon/lat positions, in metres. */
export function distanceM(a: Position, b: Position): number {
	const dLat = rad(b[1] - a[1]);
	const dLon = rad(b[0] - a[0]);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
	return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLengthM(coords: Position[]): number {
	let total = 0;
	for (let i = 1; i < coords.length; i++) total += distanceM(coords[i - 1], coords[i]);
	return total;
}

/** Area of a lon/lat ring in square metres (spherical excess approximation). */
export function ringAreaM2(ring: Position[]): number {
	if (ring.length < 4) return 0;
	let sum = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const [x1, y1] = ring[i];
		const [x2, y2] = ring[i + 1];
		sum += rad(x2 - x1) * (2 + Math.sin(rad(y1)) + Math.sin(rad(y2)));
	}
	return Math.abs((sum * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

export function polygonAreaM2(polygon: Polygon): number {
	const [outer, ...holes] = polygon.coordinates;
	return Math.max(0, ringAreaM2(outer) - holes.reduce((s, h) => s + ringAreaM2(h), 0));
}

/**
 * Spaces that fit along a curb when stalls are unmarked: whole stalls only.
 * 6.1 m (20 ft) is the common planning default for parallel parking.
 */
export function estimateCurbSpaces(lengthM: number, stallLengthM = 6.1): number {
	if (!(lengthM > 0) || !(stallLengthM > 0)) return 0;
	return Math.floor(lengthM / stallLengthM + 1e-9);
}

/** Rough lot capacity from footprint: about 30 m² per stall including aisles. */
export function estimateLotSpaces(areaM2: number, m2PerStall = 30): number {
	if (!(areaM2 > 0)) return 0;
	return Math.floor(areaM2 / m2PerStall);
}

export type BBox = [number, number, number, number];

export function geometryPositions(geom: FacilityGeometry | Polygon): Position[] {
	return geom.type === 'LineString' ? geom.coordinates : geom.coordinates.flat();
}

export function bboxOf(geoms: (FacilityGeometry | Polygon | null | undefined)[]): BBox | null {
	let minX = Infinity,
		minY = Infinity,
		maxX = -Infinity,
		maxY = -Infinity;
	for (const g of geoms) {
		if (!g) continue;
		for (const [x, y] of geometryPositions(g)) {
			if (x < minX) minX = x;
			if (y < minY) minY = y;
			if (x > maxX) maxX = x;
			if (y > maxY) maxY = y;
		}
	}
	return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

/** Midpoint along a polyline by distance, with the bearing of the segment it falls on. */
export function lineMidpoint(coords: Position[]): { point: Position; angleDeg: number } {
	const total = lineLengthM(coords);
	let walked = 0;
	for (let i = 1; i < coords.length; i++) {
		const seg = distanceM(coords[i - 1], coords[i]);
		if (walked + seg >= total / 2 || i === coords.length - 1) {
			const t = seg === 0 ? 0 : (total / 2 - walked) / seg;
			const a = coords[i - 1];
			const b = coords[i];
			const point: Position = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
			const dx = (b[0] - a[0]) * Math.cos(rad((a[1] + b[1]) / 2));
			const dy = b[1] - a[1];
			return { point, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
		}
		walked += seg;
	}
	return { point: coords[0], angleDeg: 0 };
}

export function polygonCentroid(polygon: Polygon): Position {
	const ring = polygon.coordinates[0];
	let x = 0,
		y = 0,
		a = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const [x0, y0] = ring[i];
		const [x1, y1] = ring[i + 1];
		const f = x0 * y1 - x1 * y0;
		a += f;
		x += (x0 + x1) * f;
		y += (y0 + y1) * f;
	}
	if (a === 0) {
		const n = ring.length - 1 || 1;
		return [
			ring.slice(0, n).reduce((s, p) => s + p[0], 0) / n,
			ring.slice(0, n).reduce((s, p) => s + p[1], 0) / n
		];
	}
	return [x / (3 * a), y / (3 * a)];
}

/** Web Mercator, normalised so the world spans 0..1 on both axes (y grows south). */
export function mercator([lon, lat]: Position): [number, number] {
	const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat));
	const s = Math.sin(rad(clamped));
	return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}

/**
 * Returns a projector that fits a lon/lat bbox into a width×height box with
 * padding, preserving Mercator aspect. Used for static maps in the PDF report.
 */
export function fitProjection(bbox: BBox, width: number, height: number, padding = 0) {
	const [x0, y1] = mercator([bbox[0], bbox[1]]);
	const [x1, y0] = mercator([bbox[2], bbox[3]]);
	const spanX = Math.max(x1 - x0, 1e-9);
	const spanY = Math.max(y1 - y0, 1e-9);
	const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
	const offX = (width - spanX * scale) / 2;
	const offY = (height - spanY * scale) / 2;
	const project = (p: Position): [number, number] => {
		const [mx, my] = mercator(p);
		return [offX + (mx - x0) * scale, offY + (my - y0) * scale];
	};
	// Metres per output unit at the bbox's centre latitude, for a scale bar.
	const midLat = (bbox[1] + bbox[3]) / 2;
	const metresPerUnit = (2 * Math.PI * EARTH_RADIUS_M * Math.cos(rad(midLat))) / scale;
	return { project, scale, metresPerUnit };
}

/** Closes a ring if needed and drops consecutive duplicate vertices. */
export function closeRing(ring: Position[]): Position[] {
	const out: Position[] = [];
	for (const p of ring) {
		const last = out[out.length - 1];
		if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push([p[0], p[1]]);
	}
	if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1]))
		out.push([out[0][0], out[0][1]]);
	return out;
}

/** Ray-casting point-in-polygon test on the outer ring. */
export function pointInPolygon([x, y]: Position, polygon: Polygon): boolean {
	const ring = polygon.coordinates[0];
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}
