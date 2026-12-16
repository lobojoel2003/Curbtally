import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { periodPatchSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, noContent, parseJson } from '$lib/server/http';
import { deletePeriod, listPeriods, updatePeriod } from '$lib/server/repo';
import type { RequestHandler } from './$types';

const id = (raw: string) => {
	const parsed = z.uuid().safeParse(raw);
	if (!parsed.success) error(404, 'Period not found');
	return parsed.data;
};

export const PATCH: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const patch = await parseJson(event.request, periodPatchSchema);
	const period = await db(() => updatePeriod(getSql(), study.id, id(event.params.id), patch));
	if (!period) error(404, 'Period not found');
	return json(period);
};

export const DELETE: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const periods = await listPeriods(getSql(), study.id);
	if (periods.length <= 1) error(400, 'A study needs at least one period');
	if (!(await deletePeriod(getSql(), study.id, id(event.params.id))))
		error(404, 'Period not found');
	return noContent();
};
