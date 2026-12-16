import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { sweepPatchSchema } from '$lib/schemas';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db, noContent, parseJson } from '$lib/server/http';
import { deleteSweep, updateSweep } from '$lib/server/repo';
import type { RequestHandler } from './$types';

const id = (raw: string) => {
	const parsed = z.uuid().safeParse(raw);
	if (!parsed.success) error(404, 'Sweep not found');
	return parsed.data;
};

export const PATCH: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const patch = await parseJson(event.request, sweepPatchSchema);
	const sweep = await db(() => updateSweep(getSql(), study.id, id(event.params.id), patch));
	if (!sweep) error(404, 'Sweep not found');
	return json(sweep);
};

export const DELETE: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	if (!(await deleteSweep(getSql(), study.id, id(event.params.id)))) error(404, 'Sweep not found');
	return noContent();
};
