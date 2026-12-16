import { json } from '@sveltejs/kit';
import { createStudySchema } from '$lib/schemas';
import { setAccessCookie } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { createStudy, publicStudy } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, url }) => {
	const input = await parseJson(request, createStudySchema);
	const created = await db(() => createStudy(getSql(), input));
	setAccessCookie(cookies, created.study.slug, created.organizerKey, url);
	return json(
		{
			study: publicStudy(created.study),
			organizerKey: created.organizerKey,
			volunteerKey: created.volunteerKey,
			organizerLink: `${url.origin}/s/${created.study.slug}/k/${created.organizerKey}`,
			volunteerLink: `${url.origin}/s/${created.study.slug}/k/${created.volunteerKey}`
		},
		{ status: 201 }
	);
};
