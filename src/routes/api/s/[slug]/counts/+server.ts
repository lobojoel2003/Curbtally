import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { countBatchSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, parseJson } from '$lib/server/http';
import { listCounts, upsertCounts } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'viewer');
	const sweep = event.url.searchParams.get('sweep');
	if (sweep && !z.uuid().safeParse(sweep).success) error(400, 'Bad sweep id');
	return json(await listCounts(getSql(), study.id, sweep ?? undefined));
};

/** Batch upload from the offline outbox. Idempotent and order-independent. */
export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'volunteer');
	const { counts } = await parseJson(event.request, countBatchSchema);
	return json(await db(() => upsertCounts(getSql(), study.id, counts)));
};
