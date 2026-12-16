// Turns a GeoJSON FeatureCollection (say, a city's curb or lot layer) into
// inventory records. Lines become block faces and polygons become lots;
// common property names are recognised and missing capacities are estimated.

import { estimateCurbSpaces, estimateLotSpaces, lineLengthM, polygonAreaM2 } from './geo';
import { facilitySchema, type FacilityInput } from './schemas';
import type { LineString, Polygon, Position } from './types';

export interface ImportResult {
	facilities: FacilityInput[];
	skipped: { index: number; reason: string }[];
}

const ALIASES: Record<string, string[]> = {
	label: ['label', 'name', 'title', 'id_label'],
	street: ['street', 'street_name', 'road', 'streetname'],
	side: ['side', 'street_side'],
	crossFrom: ['cross_from', 'from_street', 'from'],
	crossTo: ['cross_to', 'to_street', 'to'],
	spaces: ['spaces', 'capacity', 'stalls', 'num_spaces', 'parking_spaces'],
	accessibleSpaces: ['accessible_spaces', 'ada_spaces', 'accessible', 'disabled_spaces'],
	timeLimitMinutes: ['time_limit_minutes', 'time_limit', 'limit_minutes', 'maxstay'],
	pricing: ['pricing', 'fee', 'payment'],
	access: ['access'],
	owner: ['owner', 'operator'],
	route: ['route', 'zone'],
	notes: ['notes', 'note', 'description']
};

function prop(props: Record<string, unknown>, field: string): unknown {
	const lower = new Map(Object.entries(props).map(([k, v]) => [k.toLowerCase(), v]));
	for (const alias of ALIASES[field] ?? [field]) if (lower.has(alias)) return lower.get(alias);
	return undefined;
}

const str = (v: unknown) => (v == null ? '' : String(v).trim());

function int(v: unknown): number | null {
	if (v == null || v === '') return null;
	const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.]/g, ''));
	return Number.isFinite(n) ? Math.round(n) : null;
}

/** Accepts minutes as a number or text like "2 hr", "90 min", "2h". */
export function parseTimeLimit(v: unknown): number | null {
	if (v == null || v === '') return null;
	if (typeof v === 'number') return v > 0 ? Math.round(v) : null;
	const s = String(v).toLowerCase().trim();
	if (/^(none|no|unlimited|no limit)$/.test(s)) return null;
	const h = s.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/);
	const m = s.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/);
	if (h || m) return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0)) || null;
	const n = Number(s);
	return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

function normalizeSide(v: unknown): '' | 'N' | 'S' | 'E' | 'W' {
	const s = str(v).toUpperCase();
	const first = s.charAt(0);
	return ['N', 'S', 'E', 'W'].includes(first) ? (first as 'N' | 'S' | 'E' | 'W') : '';
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
	const s = str(v).toLowerCase();
	if ((allowed as readonly string[]).includes(s)) return s as T;
	if (s === 'yes' || s === 'paid' || s === 'meter' || s === 'metered')
		return (allowed as readonly string[]).includes('paid') ? ('paid' as T) : fallback;
	return fallback;
}

const round7 = (p: number[]): Position => [
	Math.round(p[0] * 1e7) / 1e7,
	Math.round(p[1] * 1e7) / 1e7
];

export function parseImport(input: unknown, stallLengthM = 6.1, limit = 2000): ImportResult {
	const result: ImportResult = { facilities: [], skipped: [] };
	const fc = input as { type?: string; features?: unknown[] };
	if (!fc || fc.type !== 'FeatureCollection' || !Array.isArray(fc.features)) {
		result.skipped.push({ index: -1, reason: 'Expected a GeoJSON FeatureCollection' });
		return result;
	}
	fc.features.slice(0, limit).forEach((raw, index) => {
		const feature = raw as {
			geometry?: { type?: string; coordinates?: unknown };
			properties?: Record<string, unknown> | null;
		};
		const g = feature?.geometry;
		const props = feature?.properties ?? {};
		let geom: LineString | Polygon | null = null;
		if (g?.type === 'LineString')
			geom = { type: 'LineString', coordinates: (g.coordinates as number[][]).map(round7) };
		else if (g?.type === 'MultiLineString' && (g.coordinates as unknown[]).length === 1)
			geom = { type: 'LineString', coordinates: (g.coordinates as number[][][])[0].map(round7) };
		else if (g?.type === 'Polygon')
			geom = { type: 'Polygon', coordinates: [(g.coordinates as number[][][])[0].map(round7)] };
		else if (g?.type === 'MultiPolygon' && (g.coordinates as unknown[]).length === 1)
			geom = {
				type: 'Polygon',
				coordinates: [(g.coordinates as number[][][][])[0][0].map(round7)]
			};
		if (!geom) {
			result.skipped.push({ index, reason: `Unsupported geometry ${g?.type ?? 'missing'}` });
			return;
		}
		const kind = geom.type === 'LineString' ? 'curb' : 'lot';
		let spaces = int(prop(props, 'spaces'));
		if (spaces == null) {
			spaces =
				geom.type === 'LineString'
					? estimateCurbSpaces(lineLengthM(geom.coordinates), stallLengthM)
					: estimateLotSpaces(polygonAreaM2(geom));
		}
		const street = str(prop(props, 'street'));
		const side = normalizeSide(prop(props, 'side'));
		const label =
			str(prop(props, 'label')) ||
			(street
				? `${street}${side ? ` (${side} side)` : ''}`
				: `${kind === 'curb' ? 'Block face' : 'Lot'} ${index + 1}`);
		const candidate = {
			kind,
			label,
			street,
			side,
			crossFrom: str(prop(props, 'crossFrom')),
			crossTo: str(prop(props, 'crossTo')),
			geom,
			spaces,
			accessibleSpaces: int(prop(props, 'accessibleSpaces')) ?? 0,
			timeLimitMinutes: parseTimeLimit(prop(props, 'timeLimitMinutes')),
			pricing: oneOf(prop(props, 'pricing'), ['free', 'paid', 'permit'] as const, 'free'),
			access: oneOf(prop(props, 'access'), ['public', 'customer', 'private'] as const, 'public'),
			owner: str(prop(props, 'owner')),
			route: str(prop(props, 'route')),
			notes: str(prop(props, 'notes'))
		};
		const parsed = facilitySchema.safeParse(candidate);
		if (parsed.success) result.facilities.push(parsed.data);
		else
			result.skipped.push({ index, reason: parsed.error.issues[0]?.message ?? 'Invalid feature' });
	});
	if (fc.features.length > limit)
		result.skipped.push({ index: limit, reason: `Only the first ${limit} features were read` });
	return result;
}
