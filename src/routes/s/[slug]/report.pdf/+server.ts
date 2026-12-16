import { BUILD } from '$lib/build-info';
import { requireRole } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { getBundle } from '$lib/server/repo';
import { renderReport, reportFilename } from '$lib/server/report';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async (event) => {
	const { study, role } = await requireRole(event, 'viewer');
	const bundle = await getBundle(getSql(), study, role);
	const pdf = await renderReport(bundle, {
		periodId: event.url.searchParams.get('period'),
		compareId: event.url.searchParams.get('compare'),
		origin: event.url.origin,
		build: BUILD
	});
	const download = event.url.searchParams.get('download') === '1';
	return new Response(new Uint8Array(pdf), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Length': String(pdf.length),
			'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${reportFilename(bundle)}"`,
			'Cache-Control': 'private, no-store'
		}
	});
};
