import { json } from '@sveltejs/kit';
import { BUILD } from '$lib/build-info';
import { getSql } from '$lib/server/db';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	let database = 'ok';
	try {
		await getSql()`SELECT 1`;
	} catch {
		database = 'unavailable';
	}
	return json(
		{ status: database === 'ok' ? 'ok' : 'degraded', database, ...BUILD },
		{ status: database === 'ok' ? 200 : 503 }
	);
};
