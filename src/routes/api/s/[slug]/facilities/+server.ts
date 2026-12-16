import { json } from '@sveltejs/kit';
import { facilitySchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { createFacility, listFacilities } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'viewer');
	return json(await listFacilities(getSql(), study.id));
};

export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const input = await parseJson(event.request, facilitySchema);
	const facility = await db(() => createFacility(getSql(), study.id, input));
	return json(facility, { status: 201 });
};
