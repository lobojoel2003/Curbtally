// Data access. Every function takes the SQL client first so the same code
// runs against the app's pool and against a test database.

import type { Sql } from './db';
import type {
	Count,
	Facility,
	FacilityGeometry,
	Period,
	Polygon,
	Role,
	Study,
	StudyBundle,
	Sweep
} from '../types';
import type {
	CountInput,
	CreateStudyInput,
	FacilityInput,
	FacilityPatch,
	UpdateStudyInput
} from '../schemas';
import { hashKey, newKey, slugSuffix, slugify } from './keys';
import { zonedToUtc } from '../time';

export interface StudyRecord extends Study {
	organizerKeyHash: string;
	volunteerKey: string;
}

type Row = Record<string, unknown>;

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
const num = (v: unknown) => (v == null ? null : Number(v));

function toStudy(r: Row): StudyRecord {
	return {
		id: r.id as string,
		slug: r.slug as string,
		name: r.name as string,
		place: r.place as string,
		organization: r.organization as string,
		description: r.description as string,
		timezone: r.timezone as string,
		area: (r.area as Polygon | null) ?? null,
		targetOccupancy: Number(r.targetOccupancy),
		stallLengthM: Number(r.stallLengthM),
		published: Boolean(r.published),
		isDemo: Boolean(r.isDemo),
		createdAt: iso(r.createdAt),
		updatedAt: iso(r.updatedAt),
		organizerKeyHash: r.organizerKeyHash as string,
		volunteerKey: r.volunteerKey as string
	};
}

/** Strips the secrets before a study leaves the server. */
export function publicStudy(s: StudyRecord): Study {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { organizerKeyHash, volunteerKey, ...rest } = s;
	return rest;
}

function toFacility(r: Row): Facility {
	return {
		id: r.id as string,
		studyId: r.studyId as string,
		kind: r.kind as Facility['kind'],
		label: r.label as string,
		street: r.street as string,
		side: r.side as Facility['side'],
		crossFrom: r.crossFrom as string,
		crossTo: r.crossTo as string,
		geom: r.geom as FacilityGeometry,
		spaces: Number(r.spaces),
		accessibleSpaces: Number(r.accessibleSpaces),
		timeLimitMinutes: num(r.timeLimitMinutes),
		pricing: r.pricing as Facility['pricing'],
		access: r.access as Facility['access'],
		owner: r.owner as string,
		route: r.route as string,
		position: Number(r.position),
		notes: r.notes as string,
		lengthM: num(r.lengthM),
		areaM2: num(r.areaM2)
	};
}

function toPeriod(r: Row): Period {
	return {
		id: r.id as string,
		studyId: r.studyId as string,
		name: r.name as string,
		description: r.description as string,
		position: Number(r.position)
	};
}

function toSweep(r: Row): Sweep {
	return {
		id: r.id as string,
		studyId: r.studyId as string,
		periodId: r.periodId as string,
		startsAt: iso(r.startsAt),
		locked: Boolean(r.locked),
		note: r.note as string
	};
}

function toCount(r: Row): Count {
	return {
		sweepId: r.sweepId as string,
		facilityId: r.facilityId as string,
		occupied: num(r.occupied),
		counter: r.counter as string,
		countedAt: iso(r.countedAt)
	};
}

const geomFromJson = (sql: Sql, g: FacilityGeometry | Polygon) =>
	sql`ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(g)}), 4326)`;

const studyColumns = (sql: Sql) => sql`
	id, slug, name, place, organization, description, timezone,
	ST_AsGeoJSON(area, 7)::json AS area,
	target_occupancy, stall_length_m, published, is_demo,
	organizer_key_hash, volunteer_key, created_at, updated_at`;

const facilityColumns = (sql: Sql) => sql`
	id, study_id, kind, label, street, side, cross_from, cross_to,
	ST_AsGeoJSON(geom, 7)::json AS geom,
	spaces, accessible_spaces, time_limit_minutes, pricing, access, owner, route, position, notes,
	CASE WHEN kind = 'curb' THEN ST_Length(geom::geography) END AS length_m,
	CASE WHEN kind = 'lot' THEN ST_Area(geom::geography) END AS area_m2`;

// ---------------------------------------------------------------- studies

export interface CreatedStudy {
	study: StudyRecord;
	organizerKey: string;
	volunteerKey: string;
}

export async function createStudy(
	sql: Sql,
	input: CreateStudyInput,
	options: { isDemo?: boolean; published?: boolean; slug?: string } = {}
): Promise<CreatedStudy> {
	const organizerKey = newKey();
	const volunteerKey = newKey();
	const base = slugify(`${input.name}`);
	for (let attempt = 0; attempt < 6; attempt++) {
		const slug =
			options.slug && attempt === 0 ? options.slug : `${base}-${slugSuffix(attempt < 3 ? 4 : 6)}`;
		try {
			const [row] = await sql`
				INSERT INTO studies (slug, name, place, organization, description, timezone,
					published, is_demo, organizer_key_hash, volunteer_key)
				VALUES (${slug}, ${input.name}, ${input.place}, ${input.organization ?? ''},
					${input.description ?? ''}, ${input.timezone}, ${options.published ?? false},
					${options.isDemo ?? false}, ${hashKey(organizerKey)}, ${volunteerKey})
				RETURNING ${studyColumns(sql)}`;
			const [period] = await sql`
				INSERT INTO periods (study_id, name, description, position)
				VALUES (${row.id as string}, 'Baseline', 'Counts before any change.', 0)
				RETURNING id`;
			void period;
			return { study: toStudy(row), organizerKey, volunteerKey };
		} catch (err) {
			if ((err as { code?: string }).code === '23505' && attempt < 5) continue;
			throw err;
		}
	}
	throw new Error('Could not allocate a unique slug');
}

export async function getStudy(sql: Sql, slug: string): Promise<StudyRecord | null> {
	const [row] = await sql`SELECT ${studyColumns(sql)} FROM studies WHERE slug = ${slug}`;
	return row ? toStudy(row) : null;
}

export async function updateStudy(
	sql: Sql,
	id: string,
	patch: UpdateStudyInput
): Promise<StudyRecord> {
	const entries = Object.entries(patch).filter(([, v]) => v !== undefined);
	if (!entries.length) {
		const [row] = await sql`SELECT ${studyColumns(sql)} FROM studies WHERE id = ${id}`;
		return toStudy(row);
	}
	const sets = entries
		.map(([k, v]) => sql`${sql(k)} = ${v as string | number | boolean}`)
		.reduce((a, b) => sql`${a}, ${b}`);
	const [row] = await sql`
		UPDATE studies SET ${sets} WHERE id = ${id} RETURNING ${studyColumns(sql)}`;
	return toStudy(row);
}

export async function setStudyArea(
	sql: Sql,
	id: string,
	area: Polygon | null
): Promise<StudyRecord> {
	const value = area ? geomFromJson(sql, area) : sql`NULL`;
	const [row] = await sql`
		UPDATE studies SET area = ${value} WHERE id = ${id} RETURNING ${studyColumns(sql)}`;
	return toStudy(row);
}

export async function rotateKey(
	sql: Sql,
	id: string,
	which: 'organizer' | 'volunteer'
): Promise<string> {
	const key = newKey();
	if (which === 'organizer')
		await sql`UPDATE studies SET organizer_key_hash = ${hashKey(key)} WHERE id = ${id}`;
	else await sql`UPDATE studies SET volunteer_key = ${key} WHERE id = ${id}`;
	return key;
}

export async function deleteStudy(sql: Sql, id: string): Promise<void> {
	await sql`DELETE FROM studies WHERE id = ${id}`;
}

export interface StudyListing {
	slug: string;
	name: string;
	place: string;
	organization: string;
	isDemo: boolean;
	facilities: number;
	spaces: number;
	sweeps: number;
	updatedAt: string;
}

export async function listPublishedStudies(sql: Sql, limit = 24): Promise<StudyListing[]> {
	const rows = await sql`
		SELECT s.slug, s.name, s.place, s.organization, s.is_demo, s.updated_at,
			(SELECT count(*) FROM facilities f WHERE f.study_id = s.id)::int AS facilities,
			(SELECT coalesce(sum(spaces), 0) FROM facilities f WHERE f.study_id = s.id)::int AS spaces,
			(SELECT count(*) FROM sweeps w WHERE w.study_id = s.id)::int AS sweeps
		FROM studies s
		WHERE s.published
		ORDER BY s.is_demo DESC, s.updated_at DESC
		LIMIT ${limit}`;
	return rows.map((r) => ({
		slug: r.slug as string,
		name: r.name as string,
		place: r.place as string,
		organization: r.organization as string,
		isDemo: Boolean(r.isDemo),
		facilities: Number(r.facilities),
		spaces: Number(r.spaces),
		sweeps: Number(r.sweeps),
		updatedAt: iso(r.updatedAt)
	}));
}

// ------------------------------------------------------------- facilities

export async function listFacilities(sql: Sql, studyId: string): Promise<Facility[]> {
	const rows = await sql`
		SELECT ${facilityColumns(sql)} FROM facilities
		WHERE study_id = ${studyId} ORDER BY position, created_at, id`;
	return rows.map(toFacility);
}

export async function getFacility(sql: Sql, studyId: string, id: string): Promise<Facility | null> {
	const [row] = await sql`
		SELECT ${facilityColumns(sql)} FROM facilities WHERE study_id = ${studyId} AND id = ${id}`;
	return row ? toFacility(row) : null;
}

export async function createFacility(
	sql: Sql,
	studyId: string,
	f: FacilityInput
): Promise<Facility> {
	const [row] = await sql`
		INSERT INTO facilities (study_id, kind, label, street, side, cross_from, cross_to, geom,
			spaces, accessible_spaces, time_limit_minutes, pricing, access, owner, route, notes, position)
		VALUES (${studyId}, ${f.kind}, ${f.label}, ${f.street}, ${f.side}, ${f.crossFrom}, ${f.crossTo},
			${geomFromJson(sql, f.geom)}, ${f.spaces}, ${f.accessibleSpaces}, ${f.timeLimitMinutes},
			${f.pricing}, ${f.access}, ${f.owner}, ${f.route}, ${f.notes},
			(SELECT coalesce(max(position) + 1, 0) FROM facilities WHERE study_id = ${studyId}))
		RETURNING ${facilityColumns(sql)}`;
	return toFacility(row);
}

export async function createFacilities(
	sql: Sql,
	studyId: string,
	list: FacilityInput[]
): Promise<Facility[]> {
	return sql.begin(async (tx) => {
		const out: Facility[] = [];
		for (const f of list) out.push(await createFacility(tx as unknown as Sql, studyId, f));
		return out;
	}) as Promise<Facility[]>;
}

export async function updateFacility(
	sql: Sql,
	studyId: string,
	id: string,
	patch: FacilityPatch
): Promise<Facility | null> {
	const { geom, ...rest } = patch;
	const sets = Object.entries(rest)
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => sql`${sql(k)} = ${v as string | number | null}`);
	if (geom) sets.push(sql`geom = ${geomFromJson(sql, geom)}`);
	if (!sets.length) return getFacility(sql, studyId, id);
	const [row] = await sql`
		UPDATE facilities SET ${sets.reduce((a, b) => sql`${a}, ${b}`)}
		WHERE study_id = ${studyId} AND id = ${id}
		RETURNING ${facilityColumns(sql)}`;
	return row ? toFacility(row) : null;
}

export async function deleteFacility(sql: Sql, studyId: string, id: string): Promise<boolean> {
	const res = await sql`DELETE FROM facilities WHERE study_id = ${studyId} AND id = ${id}`;
	return res.count > 0;
}

export async function reorderFacilities(sql: Sql, studyId: string, ids: string[]): Promise<void> {
	await sql`
		UPDATE facilities f SET position = o.ord - 1
		FROM unnest(${sql.array(ids)}::uuid[]) WITH ORDINALITY AS o(id, ord)
		WHERE f.id = o.id AND f.study_id = ${studyId}`;
}

// ---------------------------------------------------------------- periods

export async function listPeriods(sql: Sql, studyId: string): Promise<Period[]> {
	const rows = await sql`
		SELECT id, study_id, name, description, position FROM periods
		WHERE study_id = ${studyId} ORDER BY position, created_at`;
	return rows.map(toPeriod);
}

export async function createPeriod(
	sql: Sql,
	studyId: string,
	p: { name: string; description: string }
): Promise<Period> {
	const [row] = await sql`
		INSERT INTO periods (study_id, name, description, position)
		VALUES (${studyId}, ${p.name}, ${p.description},
			(SELECT coalesce(max(position) + 1, 0) FROM periods WHERE study_id = ${studyId}))
		RETURNING id, study_id, name, description, position`;
	return toPeriod(row);
}

export async function updatePeriod(
	sql: Sql,
	studyId: string,
	id: string,
	patch: { name?: string; description?: string; position?: number }
): Promise<Period | null> {
	const sets = Object.entries(patch)
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => sql`${sql(k)} = ${v as string | number}`);
	if (!sets.length) {
		const [row] = await sql`
			SELECT id, study_id, name, description, position FROM periods
			WHERE study_id = ${studyId} AND id = ${id}`;
		return row ? toPeriod(row) : null;
	}
	const [row] = await sql`
		UPDATE periods SET ${sets.reduce((a, b) => sql`${a}, ${b}`)}
		WHERE study_id = ${studyId} AND id = ${id}
		RETURNING id, study_id, name, description, position`;
	return row ? toPeriod(row) : null;
}

export async function deletePeriod(sql: Sql, studyId: string, id: string): Promise<boolean> {
	const res = await sql`DELETE FROM periods WHERE study_id = ${studyId} AND id = ${id}`;
	return res.count > 0;
}

// ----------------------------------------------------------------- sweeps

export async function listSweeps(sql: Sql, studyId: string): Promise<Sweep[]> {
	const rows = await sql`
		SELECT id, study_id, period_id, starts_at, locked, note FROM sweeps
		WHERE study_id = ${studyId} ORDER BY starts_at, id`;
	return rows.map(toSweep);
}

export async function createSweeps(
	sql: Sql,
	study: Pick<Study, 'id' | 'timezone'>,
	input: { periodId: string; date: string; times: string[] }
): Promise<Sweep[]> {
	const [period] = await sql`
		SELECT id FROM periods WHERE id = ${input.periodId} AND study_id = ${study.id}`;
	if (!period) throw new NotFoundError('Period not found');
	const instants = [...new Set(input.times)].map((t) =>
		zonedToUtc(input.date, t, study.timezone).toISOString()
	);
	const rows = await sql`
		INSERT INTO sweeps (study_id, period_id, starts_at)
		SELECT ${study.id}, ${input.periodId}, t::timestamptz
		FROM unnest(${sql.array(instants)}::text[]) AS t
		ON CONFLICT (period_id, starts_at) DO NOTHING
		RETURNING id, study_id, period_id, starts_at, locked, note`;
	return rows.map(toSweep);
}

export async function updateSweep(
	sql: Sql,
	studyId: string,
	id: string,
	patch: { locked?: boolean; note?: string; periodId?: string }
): Promise<Sweep | null> {
	if (patch.periodId) {
		const [period] = await sql`
			SELECT id FROM periods WHERE id = ${patch.periodId} AND study_id = ${studyId}`;
		if (!period) throw new NotFoundError('Period not found');
	}
	const sets = Object.entries(patch)
		.filter(([, v]) => v !== undefined)
		.map(([k, v]) => sql`${sql(k)} = ${v as string | boolean}`);
	const query = sets.length
		? sql`UPDATE sweeps SET ${sets.reduce((a, b) => sql`${a}, ${b}`)}
			WHERE study_id = ${studyId} AND id = ${id}
			RETURNING id, study_id, period_id, starts_at, locked, note`
		: sql`SELECT id, study_id, period_id, starts_at, locked, note FROM sweeps
			WHERE study_id = ${studyId} AND id = ${id}`;
	const [row] = await query;
	return row ? toSweep(row) : null;
}

export async function deleteSweep(sql: Sql, studyId: string, id: string): Promise<boolean> {
	const res = await sql`DELETE FROM sweeps WHERE study_id = ${studyId} AND id = ${id}`;
	return res.count > 0;
}

// ----------------------------------------------------------------- counts

export async function listCounts(sql: Sql, studyId: string, sweepId?: string): Promise<Count[]> {
	const rows = await sql`
		SELECT sweep_id, facility_id, occupied, counter, counted_at FROM counts
		WHERE study_id = ${studyId} AND occupied IS NOT NULL
		${sweepId ? sql`AND sweep_id = ${sweepId}` : sql``}
		ORDER BY sweep_id, facility_id`;
	return rows.map(toCount);
}

export interface RejectedCount {
	sweepId: string;
	facilityId: string;
	reason: 'unknown-sweep' | 'unknown-facility' | 'locked';
}

export interface UpsertResult {
	accepted: number;
	rejected: RejectedCount[];
}

/**
 * Merges a batch of counts. The newest counted_at wins for each
 * facility/sweep pair, so devices can sync in any order and retries are safe.
 */
export async function upsertCounts(
	sql: Sql,
	studyId: string,
	input: CountInput[],
	now = new Date()
): Promise<UpsertResult> {
	const latest = new Map<string, CountInput>();
	for (const c of input) {
		const key = `${c.sweepId}|${c.facilityId}`;
		const prev = latest.get(key);
		if (!prev || Date.parse(c.countedAt) >= Date.parse(prev.countedAt)) latest.set(key, c);
	}
	const list = [...latest.values()];
	const sweepIds = [...new Set(list.map((c) => c.sweepId))];
	const facilityIds = [...new Set(list.map((c) => c.facilityId))];
	const sweeps = await sql`
		SELECT id, locked FROM sweeps WHERE study_id = ${studyId} AND id = ANY(${sql.array(sweepIds)}::uuid[])`;
	const facilities = await sql`
		SELECT id FROM facilities WHERE study_id = ${studyId} AND id = ANY(${sql.array(facilityIds)}::uuid[])`;
	const sweepLocked = new Map(sweeps.map((s) => [s.id as string, Boolean(s.locked)]));
	const facilitySet = new Set(facilities.map((f) => f.id as string));

	// A phone with a clock far in the future must not win every later merge.
	const ceiling = now.getTime() + 5 * 60_000;
	const rejected: RejectedCount[] = [];
	const rows: Row[] = [];
	for (const c of list) {
		if (!sweepLocked.has(c.sweepId)) rejected.push({ ...pick(c), reason: 'unknown-sweep' });
		else if (!facilitySet.has(c.facilityId))
			rejected.push({ ...pick(c), reason: 'unknown-facility' });
		else if (sweepLocked.get(c.sweepId)) rejected.push({ ...pick(c), reason: 'locked' });
		else
			rows.push({
				sweepId: c.sweepId,
				facilityId: c.facilityId,
				studyId,
				occupied: c.occupied,
				counter: c.counter ?? '',
				countedAt: new Date(Math.min(Date.parse(c.countedAt), ceiling))
			});
	}
	if (rows.length) {
		await sql`
			INSERT INTO counts ${sql(rows as Record<string, string | number | Date | null>[], 'sweepId', 'facilityId', 'studyId', 'occupied', 'counter', 'countedAt')}
			ON CONFLICT (sweep_id, facility_id) DO UPDATE SET
				occupied = EXCLUDED.occupied,
				counter = EXCLUDED.counter,
				counted_at = EXCLUDED.counted_at,
				received_at = now()
			WHERE counts.counted_at <= EXCLUDED.counted_at`;
	}
	return { accepted: rows.length, rejected };
}

function pick(c: CountInput) {
	return { sweepId: c.sweepId, facilityId: c.facilityId };
}

// ----------------------------------------------------------------- bundle

export async function getBundle(sql: Sql, study: StudyRecord, role: Role): Promise<StudyBundle> {
	const [facilities, periods, sweeps, counts] = await Promise.all([
		listFacilities(sql, study.id),
		listPeriods(sql, study.id),
		listSweeps(sql, study.id),
		listCounts(sql, study.id)
	]);
	return { study: publicStudy(study), facilities, periods, sweeps, counts, role };
}

export class NotFoundError extends Error {}
