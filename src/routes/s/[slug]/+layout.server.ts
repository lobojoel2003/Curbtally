import { studyAccess } from '$lib/server/access';
import { getSql } from '$lib/server/db';
import { getBundle } from '$lib/server/repo';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async (event) => {
	event.depends('study:bundle');
	const { study, role } = await studyAccess(event);
	if (!role)
		return {
			locked: true as const,
			slug: study.slug,
			name: study.name,
			place: study.place,
			unlockFailed: event.url.searchParams.get('unlock') === 'failed'
		};
	const bundle = await getBundle(getSql(), study, role);
	return {
		locked: false as const,
		bundle,
		origin: event.url.origin,
		volunteerLink:
			role === 'organizer' ? `${event.url.origin}/s/${study.slug}/k/${study.volunteerKey}` : null
	};
};
