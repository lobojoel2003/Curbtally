#!/usr/bin/env node
// @ts-nocheck: plain Node script, run without a build step.
// Seeds the public demo study: real downtown street geometry (traced from
// OpenStreetMap, © OpenStreetMap contributors, ODbL) with SIMULATED counts.
// The counts come from a seeded random model, so every run produces the same
// study. Re-running replaces the previous demo.
//
//   DATABASE_URL=... node scripts/seed-demo.js
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DEMO_SLUG = 'downtown-ames-demo';
const STALL_M = 6.1;

function mulberry32(seed) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function haversine([lon1, lat1], [lon2, lat2]) {
	const rad = (d) => (d * Math.PI) / 180;
	const h =
		Math.sin(rad(lat2 - lat1) / 2) ** 2 +
		Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
	return 2 * 6371008.8 * Math.asin(Math.sqrt(h));
}

function ringArea(ring) {
	const rad = (d) => (d * Math.PI) / 180;
	let sum = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const [x1, y1] = ring[i];
		const [x2, y2] = ring[i + 1];
		sum += rad(x2 - x1) * (2 + Math.sin(rad(y1)) + Math.sin(rad(y2)));
	}
	return Math.abs((sum * 6371008.8 ** 2) / 2);
}

const SIDE = { N: 'north', S: 'south', E: 'east', W: 'west' };

function buildInventory(geo, rand) {
	const faces = geo.faces.map((f) => {
		const length = haversine(f.coords[0], f.coords[1]);
		const main = f.street === 'Main St';
		const fifth = f.street === '5th St';
		// A driveway or hydrant takes a stall off some faces.
		const spaces = Math.max(3, Math.floor(length / STALL_M) - (rand() < 0.35 ? 1 : 0));
		return {
			kind: 'curb',
			group: main ? 'main' : fifth ? 'fifth' : 'cross',
			label: `${f.street}, ${SIDE[f.side]} side, ${f.crossFrom} to ${f.crossTo}`,
			street: f.street,
			side: f.side,
			crossFrom: f.crossFrom,
			crossTo: f.crossTo,
			geom: { type: 'LineString', coordinates: f.coords },
			spaces,
			accessibleSpaces: main && spaces >= 12 ? 1 : 0,
			timeLimitMinutes: main ? 120 : fifth ? 180 : f.street === 'Kellogg Ave' ? 120 : null,
			pricing: 'free',
			access: 'public',
			owner: '',
			route: main || f.street === 'Kellogg Ave' ? 'A' : 'B'
		};
	});
	const lots = geo.lots.map((l) => {
		const spaces = Math.max(8, Math.floor(ringArea(l.coords) / 30));
		return {
			kind: 'lot',
			group: `lot-${l.access}`,
			label: l.label,
			street: l.street,
			side: '',
			crossFrom: '',
			crossTo: '',
			geom: { type: 'Polygon', coordinates: [l.coords] },
			spaces,
			accessibleSpaces: Math.max(1, Math.round(spaces / 25)),
			timeLimitMinutes: null,
			pricing: l.access === 'private' ? 'permit' : 'free',
			access: l.access,
			owner: l.owner,
			route: l.street === 'Main St' || l.street === 'Kellogg Ave' ? 'A' : 'B'
		};
	});
	// Walking order: Main Street loop first, then 5th Street, then the lots.
	const rank = (f) =>
		({ main: 0, cross: 1, fifth: 2, 'lot-public': 3, 'lot-customer': 4, 'lot-private': 5 })[
			f.group
		];
	return [...faces, ...lots].sort((a, b) => a.route.localeCompare(b.route) || rank(a) - rank(b));
}

const PROFILE = {
	weekday: { 8: 0.42, 10: 0.72, 12: 1.0, 14: 0.9, 16: 0.78, 18: 0.84 },
	saturday: { 8: 0.3, 10: 0.84, 12: 1.0, 14: 0.86, 16: 0.68, 18: 0.86 }
};
const BASE = {
	main: 0.94,
	fifth: 0.74,
	cross: 0.56,
	'lot-public': 0.48,
	'lot-customer': 0.62,
	'lot-private': 0.5
};
// A year later, with signs pointing to the city lots: demand moves off Main Street.
const AFTER_SHIFT = {
	main: -0.09,
	fifth: -0.02,
	cross: 0.02,
	'lot-public': 0.17,
	'lot-customer': 0,
	'lot-private': 0
};

const PERIODS = [
	{
		name: 'Baseline 2026',
		description: 'Thursday and Saturday counts in early June 2026, before any change.',
		days: [
			{ date: '2026-06-04', type: 'weekday', counters: ['Ana', 'Chloe'] },
			{ date: '2026-06-06', type: 'saturday', counters: ['Ben', 'Dev'] }
		],
		shift: null
	},
	{
		name: 'After wayfinding 2027',
		description:
			'The same days a year later, after signs pointing drivers to the city lots went up.',
		days: [
			{ date: '2027-06-03', type: 'weekday', counters: ['Ana', 'Eli'] },
			{ date: '2027-06-05', type: 'saturday', counters: ['Ben', 'Fatima'] }
		],
		shift: AFTER_SHIFT
	}
];

export async function seedDemo(sql, { log = console.log } = {}) {
	const geo = JSON.parse(
		await readFile(path.join(here, '..', 'db', 'demo', 'ames-geometry.json'), 'utf8')
	);
	const rand = mulberry32(20260606);
	const inventory = buildInventory(geo, rand);
	const organizerKey = randomBytes(24).toString('base64url');
	const volunteerKey = randomBytes(24).toString('base64url');

	await sql.begin(async (tx) => {
		await tx`DELETE FROM studies WHERE slug = ${DEMO_SLUG}`;
		const [study] = await tx`
			INSERT INTO studies (slug, name, place, organization, description, timezone, area,
				published, is_demo, organizer_key_hash, volunteer_key)
			VALUES (${DEMO_SLUG}, 'Downtown parking study (demo)', 'Ames, Iowa', 'Curbtally demo',
				${'A sample study to show what Curbtally produces. The block faces and lots follow real downtown streets traced from OpenStreetMap, but every count is simulated. Question: is Main Street really full, and do drivers use the city lots a block away?'},
				'America/Chicago',
				ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify({ type: 'Polygon', coordinates: [geo.area] })}), 4326),
				true, true, ${createHash('sha256').update(organizerKey).digest('hex')}, ${volunteerKey})
			RETURNING id`;

		const facilities = [];
		for (const [i, f] of inventory.entries()) {
			const [row] = await tx`
				INSERT INTO facilities (study_id, kind, label, street, side, cross_from, cross_to, geom,
					spaces, accessible_spaces, time_limit_minutes, pricing, access, owner, route, position)
				VALUES (${study.id}, ${f.kind}, ${f.label}, ${f.street}, ${f.side}, ${f.crossFrom}, ${f.crossTo},
					ST_SetSRID(ST_GeomFromGeoJSON(${JSON.stringify(f.geom)}), 4326), ${f.spaces},
					${f.accessibleSpaces}, ${f.timeLimitMinutes}, ${f.pricing}, ${f.access}, ${f.owner},
					${f.route}, ${i})
				RETURNING id`;
			facilities.push({ ...f, id: row.id, factor: 0.86 + rand() * 0.24 });
		}

		let sweeps = 0;
		let counts = 0;
		for (const [pi, p] of PERIODS.entries()) {
			const [period] = await tx`
				INSERT INTO periods (study_id, name, description, position)
				VALUES (${study.id}, ${p.name}, ${p.description}, ${pi}) RETURNING id`;
			for (const day of p.days) {
				for (const hour of [8, 10, 12, 14, 16, 18]) {
					const startsAt = new Date(`${day.date}T${String(hour).padStart(2, '0')}:00:00-05:00`);
					const note =
						hour === 10 && day.type === 'saturday'
							? 'Farmers market on Main Street'
							: hour === 8
								? 'Clear, mild'
								: '';
					const [sweep] = await tx`
						INSERT INTO sweeps (study_id, period_id, starts_at, locked, note)
						VALUES (${study.id}, ${period.id}, ${startsAt}, true, ${note}) RETURNING id`;
					sweeps++;
					const rows = [];
					facilities.forEach((f, i) => {
						const shift = p.shift ? p.shift[f.group] : 0;
						const noise = (rand() + rand() + rand() - 1.5) * 0.12;
						const rate = Math.min(
							1.06,
							Math.max(0, (BASE[f.group] + shift) * f.factor * PROFILE[day.type][hour] + noise)
						);
						rows.push({
							sweepId: sweep.id,
							facilityId: f.id,
							studyId: study.id,
							occupied: Math.round(f.spaces * rate),
							counter: day.counters[f.route === 'A' ? 0 : 1],
							countedAt: new Date(startsAt.getTime() + (i + 1) * 70_000)
						});
					});
					await tx`
						INSERT INTO counts ${tx(
							rows.map((r) => ({
								sweep_id: r.sweepId,
								facility_id: r.facilityId,
								study_id: r.studyId,
								occupied: r.occupied,
								counter: r.counter,
								counted_at: r.countedAt
							}))
						)}`;
					counts += rows.length;
				}
			}
		}
		log(
			`demo study "${DEMO_SLUG}": ${facilities.length} facilities, ${sweeps} sweeps, ${counts} counts`
		);
	});
	return { slug: DEMO_SLUG, organizerKey, volunteerKey };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	const url = process.env.DATABASE_URL;
	if (!url) {
		console.error('DATABASE_URL is not set');
		process.exit(1);
	}
	const sql = postgres(url, { max: 1, onnotice: () => {} });
	seedDemo(sql)
		.then(({ slug, organizerKey }) => {
			console.log(`organizer link: /s/${slug}/k/${organizerKey}`);
		})
		.catch((err) => {
			console.error(err);
			process.exitCode = 1;
		})
		.finally(() => sql.end());
}
