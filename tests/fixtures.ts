// Small hand-checkable study used across unit tests.
import type { Count, Facility, Period, Study, StudyBundle, Sweep } from '../src/lib/types';

let n = 0;
const id = (prefix: string) => `${prefix}-${++n}`;

export function facility(over: Partial<Facility> = {}): Facility {
	return {
		id: id('f'),
		studyId: 'study',
		kind: 'curb',
		label: 'Main St, north side',
		street: 'Main St',
		side: 'N',
		crossFrom: '1st Ave',
		crossTo: '2nd Ave',
		geom: {
			type: 'LineString',
			coordinates: [
				[-93.615, 42.0255],
				[-93.6142, 42.0255]
			]
		},
		spaces: 10,
		accessibleSpaces: 0,
		timeLimitMinutes: 120,
		pricing: 'free',
		access: 'public',
		owner: '',
		route: 'A',
		position: n,
		notes: '',
		lengthM: 66,
		areaM2: null,
		...over
	};
}

export function lot(over: Partial<Facility> = {}): Facility {
	return facility({
		kind: 'lot',
		label: 'City lot',
		street: '5th St',
		side: '',
		timeLimitMinutes: null,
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
		lengthM: null,
		areaM2: 4600,
		...over
	});
}

export const study = (over: Partial<Study> = {}): Study => ({
	id: 'study',
	slug: 'test-study',
	name: 'Test study',
	place: 'Testville',
	organization: 'Test Main Street',
	description: '',
	timezone: 'America/Chicago',
	area: null,
	targetOccupancy: 0.85,
	stallLengthM: 6.1,
	published: false,
	isDemo: false,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	...over
});

export const period = (over: Partial<Period> = {}): Period => ({
	id: id('p'),
	studyId: 'study',
	name: 'Baseline',
	description: '',
	position: 0,
	...over
});

export const sweep = (periodId: string, startsAt: string, over: Partial<Sweep> = {}): Sweep => ({
	id: id('s'),
	studyId: 'study',
	periodId,
	startsAt,
	locked: false,
	note: '',
	...over
});

export const count = (
	s: Sweep,
	f: Facility,
	occupied: number | null,
	over: Partial<Count> = {}
): Count => ({
	sweepId: s.id,
	facilityId: f.id,
	occupied,
	counter: 'Ana',
	countedAt: s.startsAt,
	...over
});

/**
 * A two-face, one-lot study with two periods. Times are in America/Chicago
 * (UTC-5 in June): 15:00Z is 10:00 AM local, 17:00Z is noon.
 */
export function smallStudy(): StudyBundle & {
	main: Facility;
	side: Facility;
	cityLot: Facility;
	empty: Facility;
	before: Period;
	after: Period;
	s10: Sweep;
	s12: Sweep;
	partial: Sweep;
	a10: Sweep;
	a12: Sweep;
} {
	const main = facility({ spaces: 10, timeLimitMinutes: 120 });
	const side = facility({
		label: 'Oak St, east side',
		street: 'Oak St',
		side: 'E',
		spaces: 10,
		timeLimitMinutes: null
	});
	const cityLot = lot({ spaces: 20 });
	const empty = facility({ label: 'No parking zone', spaces: 0 });
	const before = period({ name: 'Before', position: 0 });
	const after = period({ name: 'After', position: 1 });
	const s10 = sweep(before.id, '2026-06-06T15:00:00.000Z');
	const s12 = sweep(before.id, '2026-06-06T17:00:00.000Z');
	const partial = sweep(before.id, '2026-06-06T19:00:00.000Z');
	const a10 = sweep(after.id, '2027-06-05T15:00:00.000Z');
	const a12 = sweep(after.id, '2027-06-05T17:00:00.000Z');
	const counts: Count[] = [
		count(s10, main, 6),
		count(s10, side, 2),
		count(s10, cityLot, 4),
		count(s12, main, 12), // overfull: 2 cars beyond the 10 legal spaces
		count(s12, side, 5),
		count(s12, cityLot, 8),
		count(s12, empty, 3), // zero-space faces never count
		count(partial, main, 10), // only 10 of 40 spaces counted
		count(partial, side, null), // a cleared count
		count(a10, main, 5),
		count(a10, side, 2),
		count(a10, cityLot, 10),
		count(a12, main, 8),
		count(a12, side, 4),
		count(a12, cityLot, 16)
	];
	return {
		study: study(),
		facilities: [main, side, cityLot, empty],
		periods: [after, before].reverse(),
		sweeps: [s12, s10, partial, a10, a12],
		counts,
		role: 'organizer',
		main,
		side,
		cityLot,
		empty,
		before,
		after,
		s10,
		s12,
		partial,
		a10,
		a12
	};
}
