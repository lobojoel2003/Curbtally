import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { facilityPatchSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, noContent, parseJson } from '$lib/server/http';
import { deleteFacility, updateFacility } from '$lib/server/repo';
import type { RequestHandler } from './$types';

const id = (raw: string) => {
	const parsed = z.uuid().safeParse(raw);
	if (!parsed.success) error(404, 'Facility not found');
	return parsed.data;
};

export const PATCH: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const patch = await parseJson(event.request, facilityPatchSchema);
	const facility = await db(() => updateFacility(getSql(), study.id, id(event.params.id), patch));
	if (!facility) error(404, 'Facility not found');
	return json(facility);
};

export const DELETE: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	if (!(await deleteFacility(getSql(), study.id, id(event.params.id))))
		error(404, 'Facility not found');
	return noContent();
};
