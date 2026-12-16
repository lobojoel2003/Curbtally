// Shared domain types. These cross the server/client boundary as JSON, so
// timestamps are ISO strings and geometries are plain GeoJSON objects.

export type Position = [number, number];

export interface LineString {
	type: 'LineString';
	coordinates: Position[];
}

export interface Polygon {
	type: 'Polygon';
	coordinates: Position[][];
}

export type FacilityGeometry = LineString | Polygon;

export type FacilityKind = 'curb' | 'lot';
export type Access = 'public' | 'customer' | 'private';
export type Pricing = 'free' | 'paid' | 'permit';
export type Side = '' | 'N' | 'S' | 'E' | 'W';

/** What the current visitor may do with a study. */
export type Role = 'organizer' | 'volunteer' | 'viewer';

export interface Study {
	id: string;
	slug: string;
	name: string;
	place: string;
	organization: string;
	description: string;
	timezone: string;
	area: Polygon | null;
	targetOccupancy: number;
	stallLengthM: number;
	published: boolean;
	isDemo: boolean;
	createdAt: string;
	updatedAt: string;
}

export interface Facility {
	id: string;
	studyId: string;
	kind: FacilityKind;
	label: string;
	street: string;
	side: Side;
	crossFrom: string;
	crossTo: string;
	geom: FacilityGeometry;
	spaces: number;
	accessibleSpaces: number;
	timeLimitMinutes: number | null;
	pricing: Pricing;
	access: Access;
	owner: string;
	route: string;
	position: number;
	notes: string;
	/** Curb length in metres, for curb faces. */
	lengthM: number | null;
	/** Footprint in square metres, for lots. */
	areaM2: number | null;
}

export interface Period {
	id: string;
	studyId: string;
	name: string;
	description: string;
	position: number;
}

export interface Sweep {
	id: string;
	studyId: string;
	periodId: string;
	startsAt: string;
	locked: boolean;
	note: string;
}

export interface Count {
	sweepId: string;
	facilityId: string;
	/** null marks a count that was entered and then cleared. */
	occupied: number | null;
	counter: string;
	countedAt: string;
}

export interface StudyBundle {
	study: Study;
	facilities: Facility[];
	periods: Period[];
	sweeps: Sweep[];
	counts: Count[];
	role: Role;
}

export interface BuildInfo {
	version: string;
	buildNumber: string;
	commit: string;
	builtAt: string;
}
