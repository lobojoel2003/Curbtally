import { error, redirect } from '@sveltejs/kit';
import { cookieName, roleAtLeast, roleForKey, setAccessCookie } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { getStudy } from '$lib/server/repo';
import type { RequestHandler } from './$types';

/**
 * The share link. Swaps the key in the URL for a cookie and redirects, so the
 * key does not linger in the address bar or leak through the Referer header.
 */
export const GET: RequestHandler = async ({ params, cookies, url }) => {
	const study = await getStudy(getSql(), params.slug);
	if (!study) error(404, 'Study not found');
	const role = /^[A-Za-z0-9_-]{16,64}$/.test(params.key) ? roleForKey(study, params.key) : null;
	if (!role) error(403, 'This link is no longer valid. Ask the organizer for a new one.');
	const current = roleForKey(study, cookies.get(cookieName(study.slug)));
	// Never downgrade an organizer who opens the volunteer link on the same device.
	if (!roleAtLeast(current, role)) setAccessCookie(cookies, study.slug, params.key, url);
	const effective = roleAtLeast(current, role) ? current : role;
	redirect(303, effective === 'organizer' ? `/s/${study.slug}` : `/s/${study.slug}/count`);
};
