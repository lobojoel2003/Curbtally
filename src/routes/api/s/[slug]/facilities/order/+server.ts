import { reorderSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { noContent, parseJson } from '$lib/server/http';
import { reorderFacilities } from '$lib/server/repo';
import type { RequestHandler } from './$types';

/** Sets the walking order volunteers see on the count screen. */
export const PUT: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const { ids } = await parseJson(event.request, reorderSchema);
	await reorderFacilities(getSql(), study.id, ids);
	return noContent();
};
