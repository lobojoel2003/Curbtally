// Request validation shared by the API and the forms that call it.
import { z } from 'zod';
import { isValidTimeZone } from './time';

const trimmed = (max: number) => z.string().trim().max(max);

export const positionSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

const samePos = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1];

export const lineStringSchema = z.object({
	type: z.literal('LineString'),
	coordinates: z
		.array(positionSchema)
		.min(2)
		.max(500)
		.refine((c) => c.some((p) => !samePos(p, c[0])), 'Line needs two distinct points')
});

export const polygonSchema = z.object({
	type: z.literal('Polygon'),
	coordinates: z
		.array(
			z
				.array(positionSchema)
				.min(4)
				.max(2000)
				.refine((r) => samePos(r[0], r[r.length - 1]), 'Polygon ring must be closed')
		)
		.length(1, 'Polygons with holes are not supported')
});

export const geometrySchema = z.discriminatedUnion('type', [lineStringSchema, polygonSchema]);

const timezone = z.string().trim().min(1).max(64).refine(isValidTimeZone, 'Unknown time zone');

export const createStudySchema = z.object({
	name: trimmed(160).min(1, 'Give the study a name'),
	place: trimmed(160).min(1, 'Which town or district?'),
	organization: trimmed(160).default(''),
	description: trimmed(4000).default(''),
	timezone
});

export const updateStudySchema = z
	.object({
		name: trimmed(160).min(1),
		place: trimmed(160).min(1),
		organization: trimmed(160),
		description: trimmed(4000),
		timezone,
		targetOccupancy: z.number().min(0.5).max(1),
		stallLengthM: z.number().min(3).max(12),
		published: z.boolean()
	})
	.partial();

export const areaSchema = z.object({ area: polygonSchema.nullable() });

const facilityFields = {
	kind: z.enum(['curb', 'lot']),
	label: trimmed(160).min(1, 'Give it a label'),
	street: trimmed(120).default(''),
	side: z.enum(['', 'N', 'S', 'E', 'W']).default(''),
	crossFrom: trimmed(120).default(''),
	crossTo: trimmed(120).default(''),
	geom: geometrySchema,
	spaces: z.number().int().min(0).max(5000),
	accessibleSpaces: z.number().int().min(0).max(5000).default(0),
	timeLimitMinutes: z.number().int().min(1).max(1440).nullable().default(null),
	pricing: z.enum(['free', 'paid', 'permit']).default('free'),
	access: z.enum(['public', 'customer', 'private']).default('public'),
	owner: trimmed(160).default(''),
	route: trimmed(60).default(''),
	notes: trimmed(2000).default('')
};

type FacilityShape = {
	kind?: 'curb' | 'lot';
	geom?: { type: string };
	spaces?: number;
	accessibleSpaces?: number;
};

const kindMatchesGeom = (f: FacilityShape) =>
	!f.kind ||
	!f.geom ||
	(f.kind === 'curb' ? f.geom.type === 'LineString' : f.geom.type === 'Polygon');

const accessibleWithinSpaces = (f: FacilityShape) =>
	f.spaces == null || f.accessibleSpaces == null || f.accessibleSpaces <= f.spaces;

export const facilitySchema = z
	.object(facilityFields)
	.refine(kindMatchesGeom, { message: 'Curbs are lines and lots are polygons', path: ['geom'] })
	.refine(accessibleWithinSpaces, {
		message: 'Accessible spaces cannot exceed total spaces',
		path: ['accessibleSpaces']
	});

export const facilityPatchSchema = z
	.object({
		label: facilityFields.label,
		street: trimmed(120),
		side: z.enum(['', 'N', 'S', 'E', 'W']),
		crossFrom: trimmed(120),
		crossTo: trimmed(120),
		geom: geometrySchema,
		spaces: facilityFields.spaces,
		accessibleSpaces: z.number().int().min(0).max(5000),
		timeLimitMinutes: z.number().int().min(1).max(1440).nullable(),
		pricing: z.enum(['free', 'paid', 'permit']),
		access: z.enum(['public', 'customer', 'private']),
		owner: trimmed(160),
		route: trimmed(60),
		notes: trimmed(2000)
	})
	.partial();

export const reorderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(5000) });

export const periodSchema = z.object({
	name: trimmed(80).min(1, 'Name the period'),
	description: trimmed(2000).default('')
});

export const periodPatchSchema = z
	.object({
		name: trimmed(80).min(1),
		description: trimmed(2000),
		position: z.number().int().min(0).max(10000)
	})
	.partial();

const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM');

export const sweepBatchSchema = z.object({
	periodId: z.uuid(),
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
	times: z.array(hm).min(1).max(48)
});

export const sweepPatchSchema = z
	.object({ locked: z.boolean(), note: trimmed(500), periodId: z.uuid() })
	.partial();

export const countSchema = z.object({
	sweepId: z.uuid(),
	facilityId: z.uuid(),
	occupied: z.number().int().min(0).max(5000).nullable(),
	counter: trimmed(80).default(''),
	countedAt: z.iso.datetime({ offset: true })
});

export const countBatchSchema = z.object({ counts: z.array(countSchema).min(1).max(1000) });

export const rotateKeySchema = z.object({ which: z.enum(['organizer', 'volunteer']) });

export type CreateStudyInput = z.infer<typeof createStudySchema>;
export type UpdateStudyInput = z.infer<typeof updateStudySchema>;
export type FacilityInput = z.infer<typeof facilitySchema>;
export type FacilityPatch = z.infer<typeof facilityPatchSchema>;
export type CountInput = z.infer<typeof countSchema>;

/** Flattens a ZodError into "field: message" lines for API responses. */
export function describeIssues(error: z.ZodError): string {
	return error.issues
		.slice(0, 5)
		.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
		.join('; ');
}
