import { json } from '@sveltejs/kit';
import { updateStudySchema } from '$lib/schemas';
import { clearAccessCookie, requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, noContent, parseJson } from '$lib/server/http';
import { deleteStudy, getBundle, publicStudy, updateStudy } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { study, role } = await requireRole(event, 'viewer');
	return json(await getBundle(getSql(), study, role));
};

export const PATCH: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const patch = await parseJson(event.request, updateStudySchema);
	const updated = await db(() => updateStudy(getSql(), study.id, patch));
	return json(publicStudy(updated));
};

export const DELETE: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	await deleteStudy(getSql(), study.id);
	clearAccessCookie(event.cookies, study.slug);
	return noContent();
};
