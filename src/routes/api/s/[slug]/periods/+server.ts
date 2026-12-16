import { json } from '@sveltejs/kit';
import { periodSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { createPeriod } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const input = await parseJson(event.request, periodSchema);
	return json(await db(() => createPeriod(getSql(), study.id, input)), { status: 201 });
};
