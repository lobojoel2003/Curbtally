import { error, json } from '@sveltejs/kit';
import type { z } from 'zod';
import { describeIssues } from '../schemas';
import { NotFoundError } from './repo';

/** Parses a JSON request body against a schema, failing with a 400 that says what is wrong. */
export async function parseJson<T extends z.ZodType>(
	request: Request,
	schema: T
): Promise<z.infer<T>> {
	let body: unknown;
	try {
		body = await request.json();
	} catch {
		error(400, 'Request body must be JSON');
	}
	const result = schema.safeParse(body);
	if (!result.success) error(400, describeIssues(result.error));
	return result.data;
}

const PG_MESSAGES: Record<string, string> = {
	facilities_geom_valid: 'That shape crosses itself. Redraw it without overlapping edges.',
	facilities_accessible_le_spaces: 'Accessible spaces cannot exceed total spaces.',
	facilities_geom_matches_kind: 'Curbs must be drawn as lines and lots as polygons.',
	periods_study_id_name_key: 'A period with that name already exists.'
};

/**
 * Runs a database operation and turns the errors a user can cause (bad
 * geometry, broken constraints, duplicates) into 4xx responses.
 */
export async function db<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		if (err instanceof NotFoundError) error(404, err.message);
		const e = err as { code?: string; constraint_name?: string; message?: string };
		const friendly = e.constraint_name ? PG_MESSAGES[e.constraint_name] : undefined;
		if (e.code === '23514') error(400, friendly ?? 'A value is out of range.');
		if (e.code === '23505') error(409, friendly ?? 'That already exists.');
		if (e.code === '22P02' || e.code === '22023') error(400, 'A value has the wrong format.');
		if (e.code === 'XX000' && /geojson|geometry/i.test(e.message ?? ''))
			error(400, 'The geometry could not be read.');
		throw err;
	}
}

export const noContent = () => new Response(null, { status: 204 });

export { json };
