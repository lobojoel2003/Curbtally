import { error, redirect } from '@sveltejs/kit';
import { roleForKey, setAccessCookie } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { getStudy } from '$lib/server/repo';
import type { RequestHandler } from './$types';

/** Form fallback for people who were sent a key or a full link to paste. */
export const POST: RequestHandler = async ({ params, request, cookies, url }) => {
	const study = await getStudy(getSql(), params.slug);
	if (!study) error(404, 'Study not found');
	const form = await request.formData();
	const raw = String(form.get('key') ?? '').trim();
	const key = raw.split('/k/').pop()?.split(/[?#]/)[0] ?? '';
	const role = /^[A-Za-z0-9_-]{16,64}$/.test(key) ? roleForKey(study, key) : null;
	if (!role) redirect(303, `/s/${study.slug}?unlock=failed`);
	setAccessCookie(cookies, study.slug, key, url);
	redirect(303, role === 'organizer' ? `/s/${study.slug}` : `/s/${study.slug}/count`);
};
