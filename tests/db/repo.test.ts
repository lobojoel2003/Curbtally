// Integration tests against a real Postgres + PostGIS database.
// Set TEST_DATABASE_URL (or DATABASE_URL); the suite is skipped without one.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSql, type Sql } from '../../src/lib/server/db';
import { hashKey } from '../../src/lib/server/keys';
import {
	createFacilities,
	createFacility,
	createPeriod,
	createStudy,
	createSweeps,
	deleteFacility,
	deletePeriod,
	deleteStudy,
	deleteSweep,
	getBundle,
	getStudy,
	listCounts,
	listFacilities,
	listPeriods,
	listPublishedStudies,
	listSweeps,
	reorderFacilities,
	rotateKey,
	setStudyArea,
	updateFacility,
	updatePeriod,
	updateStudy,
	updateSweep,
	upsertCounts,
	NotFoundError,
	type StudyRecord
} from '../../src/lib/server/repo';
import { facilitySchema } from '../../src/lib/schemas';
import { migrate } from '../../scripts/migrate.js';
import { DEMO_SLUG, seedDemo } from '../../scripts/seed-demo.js';

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

const curb = (over: Record<string, unknown> = {}) =>
	facilitySchema.parse({
		kind: 'curb',
		label: 'Main St, north side',
		street: 'Main St',
		geom: {
			type: 'LineString',
			coordinates: [
				[-93.6155, 42.0255],
				[-93.6135, 42.0255]
			]
		},
		spaces: 20,
		timeLimitMinutes: 120,
		...over
	});

const lot = (over: Record<string, unknown> = {}) =>
	facilitySchema.parse({
		kind: 'lot',
		label: 'City lot',
		geom: {
			type: 'Polygon',
			coordinates: [
				[
					[-93.615, 42.025],
					[-93.614, 42.025],
					[-93.614, 42.0245],
					[-93.615, 42.0245],
					[-93.615, 42.025]
				]
			]
		},
		spaces: 40,
		...over
	});

describe.skipIf(!url)('repository on PostGIS', () => {
	let sql: Sql;
	let study: StudyRecord;
	const created: string[] = [];

	beforeAll(async () => {
		await migrate(url, { log: () => {} });
		sql = createSql(url as string, 4);
		const res = await createStudy(sql, {
			name: 'Integration test',
			place: 'Ames, Iowa',
			organization: '',
			description: '',
			timezone: 'America/Chicago'
		});
		study = res.study;
		created.push(study.id);
		expect(study.organizerKeyHash).toBe(hashKey(res.organizerKey));
		expect(study.volunteerKey).toBe(res.volunteerKey);
	});

	afterAll(async () => {
		if (!sql) return;
		for (const id of created) await deleteStudy(sql, id);
		await sql.end();
	});

	it('migrations are idempotent', async () => {
		const lines: string[] = [];
		await migrate(url, { log: (l: string) => lines.push(l) });
		expect(lines).toEqual(['database is up to date']);
	});

	it('creates a study with a unique slug and a baseline period', async () => {
		expect(study.slug).toMatch(/^integration-test-[a-z2-9]{4}$/);
		expect(study.targetOccupancy).toBe(0.85);
		expect(await listPeriods(sql, study.id)).toMatchObject([{ name: 'Baseline', position: 0 }]);
		const again = await createStudy(
			sql,
			{ name: 'Integration test', place: 'x', organization: '', description: '', timezone: 'UTC' },
			{ slug: study.slug }
		);
		created.push(again.study.id);
		expect(again.study.slug).not.toBe(study.slug);
	});

	it('updates settings and the study area', async () => {
		const updated = await updateStudy(sql, study.id, {
			targetOccupancy: 0.9,
			stallLengthM: 6.5,
			published: true
		});
		expect(updated).toMatchObject({ targetOccupancy: 0.9, stallLengthM: 6.5, published: true });
		const area = {
			type: 'Polygon' as const,
			coordinates: [
				[
					[-93.62, 42.02],
					[-93.61, 42.02],
					[-93.61, 42.03],
					[-93.62, 42.02]
				] as [number, number][]
			]
		};
		expect((await setStudyArea(sql, study.id, area)).area?.type).toBe('Polygon');
		expect((await setStudyArea(sql, study.id, null)).area).toBeNull();
		expect((await updateStudy(sql, study.id, {})).id).toBe(study.id);
		const listing = await listPublishedStudies(sql);
		expect(listing.some((s) => s.slug === study.slug)).toBe(true);
	});

	it('stores facilities with PostGIS measurements', async () => {
		const f = await createFacility(sql, study.id, curb());
		expect(f.lengthM).toBeGreaterThan(160);
		expect(f.lengthM).toBeLessThan(170);
		expect(f.areaM2).toBeNull();
		const l = await createFacility(sql, study.id, lot());
		expect(l.areaM2).toBeGreaterThan(4000);
		expect(l.position).toBe(f.position + 1);
	});

	it('refuses self-intersecting lots and mismatched geometry', async () => {
		const bowtie = {
			type: 'Polygon',
			coordinates: [
				[
					[-93.615, 42.025],
					[-93.614, 42.0245],
					[-93.614, 42.025],
					[-93.615, 42.0245],
					[-93.615, 42.025]
				]
			]
		};
		await expect(
			createFacility(sql, study.id, { ...lot(), geom: bowtie as never })
		).rejects.toMatchObject({ code: '23514', constraint_name: 'facilities_geom_valid' });
		const [f] = await listFacilities(sql, study.id);
		await expect(updateFacility(sql, study.id, f.id, { geom: lot().geom })).rejects.toMatchObject({
			constraint_name: 'facilities_geom_matches_kind'
		});
		await expect(
			updateFacility(sql, study.id, f.id, { accessibleSpaces: 99 })
		).rejects.toMatchObject({ code: '23514' });
	});

	it('patches, reorders and deletes facilities', async () => {
		const [a, b] = await listFacilities(sql, study.id);
		const patched = await updateFacility(sql, study.id, a.id, {
			crossFrom: '1st Ave',
			timeLimitMinutes: null,
			spaces: 18
		});
		expect(patched).toMatchObject({ crossFrom: '1st Ave', timeLimitMinutes: null, spaces: 18 });
		expect(await updateFacility(sql, study.id, crypto.randomUUID(), { spaces: 1 })).toBeNull();
		await reorderFacilities(sql, study.id, [b.id, a.id]);
		expect((await listFacilities(sql, study.id)).map((f) => f.id)).toEqual([b.id, a.id]);
		const extra = await createFacilities(sql, study.id, [curb({ label: 'Temp' })]);
		expect(await deleteFacility(sql, study.id, extra[0].id)).toBe(true);
		expect(await deleteFacility(sql, study.id, extra[0].id)).toBe(false);
	});

	it('schedules sweeps in the study time zone without duplicates', async () => {
		const [period] = await listPeriods(sql, study.id);
		const sweeps = await createSweeps(sql, study, {
			periodId: period.id,
			date: '2026-06-06',
			times: ['10:00', '12:00', '12:00']
		});
		expect(sweeps.map((s) => s.startsAt)).toEqual([
			'2026-06-06T15:00:00.000Z',
			'2026-06-06T17:00:00.000Z'
		]);
		expect(
			await createSweeps(sql, study, { periodId: period.id, date: '2026-06-06', times: ['10:00'] })
		).toEqual([]);
		await expect(
			createSweeps(sql, study, {
				periodId: crypto.randomUUID(),
				date: '2026-06-06',
				times: ['10:00']
			})
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it('merges counts last-write-wins and refuses what cannot apply', async () => {
		const [f] = await listFacilities(sql, study.id);
		const [s10, s12] = await listSweeps(sql, study.id);
		const c = (
			occupied: number | null,
			countedAt: string,
			sweepId = s10.id,
			facilityId = f.id
		) => ({ sweepId, facilityId, occupied, counter: 'Ana', countedAt });

		expect(
			await upsertCounts(sql, study.id, [
				c(5, '2026-06-06T15:05:00Z'),
				c(7, '2026-06-06T15:06:00Z')
			])
		).toEqual({ accepted: 1, rejected: [] });
		await upsertCounts(sql, study.id, [c(2, '2026-06-06T15:01:00Z')]);
		expect((await listCounts(sql, study.id, s10.id))[0].occupied).toBe(7);

		await upsertCounts(sql, study.id, [c(null, '2026-06-06T15:09:00Z')]);
		expect(await listCounts(sql, study.id, s10.id)).toEqual([]);
		await upsertCounts(sql, study.id, [c(9, '2026-06-06T15:10:00Z')]);
		expect((await listCounts(sql, study.id, s10.id))[0].occupied).toBe(9);

		await updateSweep(sql, study.id, s12.id, { locked: true, note: 'Rain' });
		const res = await upsertCounts(sql, study.id, [
			c(1, '2026-06-06T17:01:00Z', s12.id),
			c(1, '2026-06-06T17:01:00Z', crypto.randomUUID()),
			c(1, '2026-06-06T17:01:00Z', s10.id, crypto.randomUUID())
		]);
		expect(res.accepted).toBe(0);
		expect(res.rejected.map((r) => r.reason).sort()).toEqual([
			'locked',
			'unknown-facility',
			'unknown-sweep'
		]);
	});

	it('caps timestamps from phones with clocks in the future', async () => {
		const [f] = await listFacilities(sql, study.id);
		const [s10] = await listSweeps(sql, study.id);
		const now = new Date('2026-06-06T15:30:00Z');
		await upsertCounts(
			sql,
			study.id,
			[
				{
					sweepId: s10.id,
					facilityId: f.id,
					occupied: 3,
					counter: '',
					countedAt: '2099-01-01T00:00:00Z'
				}
			],
			now
		);
		const [row] = await listCounts(sql, study.id, s10.id);
		expect(row.countedAt).toBe('2026-06-06T15:35:00.000Z');
	});

	it('manages periods and moves sweeps between them', async () => {
		const p = await createPeriod(sql, study.id, { name: 'After', description: '' });
		expect(p.position).toBe(1);
		await expect(
			createPeriod(sql, study.id, { name: 'After', description: '' })
		).rejects.toMatchObject({ code: '23505' });
		expect(await updatePeriod(sql, study.id, p.id, { description: 'Later' })).toMatchObject({
			description: 'Later'
		});
		const [s10] = await listSweeps(sql, study.id);
		expect(await updateSweep(sql, study.id, s10.id, { periodId: p.id })).toMatchObject({
			periodId: p.id
		});
		await updateSweep(sql, study.id, s10.id, {
			periodId: (await listPeriods(sql, study.id))[0].id
		});
		expect(await deletePeriod(sql, study.id, p.id)).toBe(true);
	});

	it('returns the full bundle without secrets', async () => {
		const bundle = await getBundle(sql, study, 'organizer');
		expect(bundle.facilities).toHaveLength(2);
		expect(bundle.sweeps).toHaveLength(2);
		expect(bundle.counts.length).toBeGreaterThan(0);
		expect(bundle.study).not.toHaveProperty('organizerKeyHash');
		expect(bundle.study).not.toHaveProperty('volunteerKey');
	});

	it('rotates keys', async () => {
		const key = await rotateKey(sql, study.id, 'organizer');
		expect((await getStudy(sql, study.slug))?.organizerKeyHash).toBe(hashKey(key));
		const vkey = await rotateKey(sql, study.id, 'volunteer');
		expect((await getStudy(sql, study.slug))?.volunteerKey).toBe(vkey);
	});

	it('deletes sweeps and cascades a study delete', async () => {
		const [, s12] = await listSweeps(sql, study.id);
		expect(await deleteSweep(sql, study.id, s12.id)).toBe(true);
		const temp = await createStudy(sql, {
			name: 'Temp',
			place: 'x',
			organization: '',
			description: '',
			timezone: 'UTC'
		});
		await createFacility(sql, temp.study.id, curb());
		await deleteStudy(sql, temp.study.id);
		expect(await getStudy(sql, temp.study.slug)).toBeNull();
		const [{ n }] =
			await sql`SELECT count(*)::int AS n FROM facilities WHERE study_id = ${temp.study.id}`;
		expect(n).toBe(0);
	});

	it('seeds the demo study reproducibly', async () => {
		const plain = (await import('postgres')).default(url as string, { max: 1, onnotice: () => {} });
		try {
			await seedDemo(plain, { log: () => {} });
			const first =
				await sql`SELECT sum(occupied)::int AS n FROM counts c JOIN studies s ON s.id = c.study_id WHERE s.slug = ${DEMO_SLUG}`;
			await seedDemo(plain, { log: () => {} });
			const second =
				await sql`SELECT sum(occupied)::int AS n FROM counts c JOIN studies s ON s.id = c.study_id WHERE s.slug = ${DEMO_SLUG}`;
			expect(second[0].n).toBe(first[0].n);
			const demo = await getStudy(sql, DEMO_SLUG);
			expect(demo).toMatchObject({ isDemo: true, published: true });
			const bundle = await getBundle(sql, demo as StudyRecord, 'viewer');
			expect(bundle.facilities).toHaveLength(36);
			expect(bundle.sweeps).toHaveLength(24);
			expect(bundle.counts).toHaveLength(864);
		} finally {
			await plain.end();
		}
	});
});
