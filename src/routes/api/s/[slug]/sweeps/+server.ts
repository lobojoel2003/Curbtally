import { json } from '@sveltejs/kit';
import { sweepBatchSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { createSweeps } from '$lib/server/repo';
import type { RequestHandler } from './$types';

/** Schedules one sweep per listed time on a date, in the study's time zone. */
export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const input = await parseJson(event.request, sweepBatchSchema);
	const created = await db(() => createSweeps(getSql(), study, input));
	return json(created, { status: 201 });
};
