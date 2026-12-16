import { json } from '@sveltejs/kit';
import { areaSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { publicStudy, setStudyArea } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const { area } = await parseJson(event.request, areaSchema);
	const updated = await db(() => setStudyArea(getSql(), study.id, area));
	return json(publicStudy(updated));
};
