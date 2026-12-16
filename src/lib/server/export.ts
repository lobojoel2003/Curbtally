// Open-data exports. Inventory and counts are published under CC BY 4.0.
// Volunteer names are never exported.

import { localDateKey, localTimeKey } from '../time';
import type { StudyBundle } from '../types';

export const DATA_LICENSE = 'CC-BY-4.0';
export const DATA_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';

type Cell = string | number | null | undefined;

/** RFC 4180 quoting plus a guard against spreadsheet formula injection. */
export function csvCell(value: Cell): string {
	if (value == null) return '';
	if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
	let s = value;
	if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: Cell[][]): string {
	return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const round = (v: number | null, digits: number) =>
	v == null ? null : Math.round(v * 10 ** digits) / 10 ** digits;

export function inventoryCsv(bundle: StudyBundle): string {
	return toCsv(
		[
			'facility_id',
			'kind',
			'label',
			'street',
			'side',
			'cross_from',
			'cross_to',
			'spaces',
			'accessible_spaces',
			'time_limit_minutes',
			'pricing',
			'access',
			'owner',
			'route',
			'length_m',
			'area_m2',
			'notes'
		],
		bundle.facilities.map((f) => [
			f.id,
			f.kind,
			f.label,
			f.street,
			f.side,
			f.crossFrom,
			f.crossTo,
			f.spaces,
			f.accessibleSpaces,
			f.timeLimitMinutes,
			f.pricing,
			f.access,
			f.owner,
			f.route,
			round(f.lengthM, 1),
			round(f.areaM2, 0),
			f.notes
		])
	);
}

export function countsCsv(bundle: StudyBundle): string {
	const tz = bundle.study.timezone;
	const facilities = new Map(bundle.facilities.map((f) => [f.id, f]));
	const sweeps = new Map(bundle.sweeps.map((s) => [s.id, s]));
	const periods = new Map(bundle.periods.map((p) => [p.id, p]));
	const rows: Cell[][] = [];
	const sorted = [...bundle.counts].sort((a, b) => {
		const sa = sweeps.get(a.sweepId)?.startsAt ?? '';
		const sb = sweeps.get(b.sweepId)?.startsAt ?? '';
		return (
			sa.localeCompare(sb) ||
			(facilities.get(a.facilityId)?.position ?? 0) - (facilities.get(b.facilityId)?.position ?? 0)
		);
	});
	for (const c of sorted) {
		const f = facilities.get(c.facilityId);
		const s = sweeps.get(c.sweepId);
		if (!f || !s || c.occupied == null) continue;
		rows.push([
			periods.get(s.periodId)?.name ?? '',
			s.id,
			localDateKey(s.startsAt, tz),
			localTimeKey(s.startsAt, tz),
			s.startsAt,
			f.id,
			f.label,
			f.kind,
			f.street,
			f.spaces,
			c.occupied,
			f.spaces > 0 ? round(c.occupied / f.spaces, 4) : null
		]);
	}
	return toCsv(
		[
			'period',
			'sweep_id',
			'local_date',
			'local_time',
			'starts_at_utc',
			'facility_id',
			'label',
			'kind',
			'street',
			'spaces',
			'occupied',
			'occupancy'
		],
		rows
	);
}

export function inventoryGeoJson(bundle: StudyBundle, origin: string) {
	const { study } = bundle;
	return {
		type: 'FeatureCollection',
		name: study.name,
		license: DATA_LICENSE,
		license_url: DATA_LICENSE_URL,
		attribution: `${study.organization || study.place} volunteers via Curbtally`,
		source: `${origin}/s/${study.slug}`,
		timezone: study.timezone,
		features: [
			...(study.area
				? [
						{
							type: 'Feature',
							id: 'study-area',
							geometry: study.area,
							properties: { role: 'study-area' }
						}
					]
				: []),
			...bundle.facilities.map((f) => ({
				type: 'Feature',
				id: f.id,
				geometry: f.geom,
				properties: {
					kind: f.kind,
					label: f.label,
					street: f.street,
					side: f.side,
					cross_from: f.crossFrom,
					cross_to: f.crossTo,
					spaces: f.spaces,
					accessible_spaces: f.accessibleSpaces,
					time_limit_minutes: f.timeLimitMinutes,
					pricing: f.pricing,
					access: f.access,
					owner: f.owner,
					route: f.route,
					length_m: round(f.lengthM, 1),
					area_m2: round(f.areaM2, 0)
				}
			}))
		]
	};
}
