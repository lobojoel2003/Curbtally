import { error } from '@sveltejs/kit';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { DATA_LICENSE_URL, countsCsv, inventoryCsv, inventoryGeoJson } from '$lib/server/export';
import { getBundle } from '$lib/server/repo';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { study, role } = await requireRole(event, 'viewer');
	const file = event.params.file;
	if (!['inventory.csv', 'counts.csv', 'inventory.geojson'].includes(file))
		error(404, 'No such file');
	const bundle = await getBundle(getSql(), study, role);
	const body =
		file === 'inventory.csv'
			? inventoryCsv(bundle)
			: file === 'counts.csv'
				? countsCsv(bundle)
				: JSON.stringify(inventoryGeoJson(bundle, event.url.origin), null, 1);
	const type = file.endsWith('.csv') ? 'text/csv; charset=utf-8' : 'application/geo+json';
	return new Response(body, {
		headers: {
			'Content-Type': type,
			'Content-Disposition': `attachment; filename="${study.slug}-${file}"`,
			Link: `<${DATA_LICENSE_URL}>; rel="license"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
