import { json } from '@sveltejs/kit';
import { rotateKeySchema } from '$lib/schemas';
import { requireRole, setAccessCookie } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { parseJson } from '$lib/server/http';
import { rotateKey } from '$lib/server/repo';
import type { RequestHandler } from './$types';

/** Issues a new key, which immediately invalidates the old link. */
export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const { which } = await parseJson(event.request, rotateKeySchema);
	const key = await rotateKey(getSql(), study.id, which);
	if (which === 'organizer') setAccessCookie(event.cookies, study.slug, key, event.url);
	return json({ which, key, link: `${event.url.origin}/s/${study.slug}/k/${key}` });
};
