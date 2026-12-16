import { error, json } from '@sveltejs/kit';
import { parseImport } from '$lib/import';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { db } from '$lib/server/http';
import { createFacilities } from '$lib/server/repo';
import type { RequestHandler } from './$types';

const MAX_BYTES = 5 * 1024 * 1024;

export const POST: RequestHandler = async (event) => {
	const { study } = await requireRole(event, 'organizer');
	const length = Number(event.request.headers.get('content-length') ?? 0);
	if (length > MAX_BYTES) error(413, 'GeoJSON files up to 5 MB can be imported');
	let body: unknown;
	try {
		body = JSON.parse(await event.request.text());
	} catch {
		error(400, 'That file is not valid JSON');
	}
	const { facilities, skipped } = parseImport(body, study.stallLengthM);
	if (!facilities.length) error(400, skipped[0]?.reason ?? 'No usable features found');
	const created = await db(() => createFacilities(getSql(), study.id, facilities));
	return json({ imported: created.length, skipped }, { status: 201 });
};
