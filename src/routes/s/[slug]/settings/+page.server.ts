import { requirePageRole } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent, params }) => {
	const data = await parent();
	const bundle = requirePageRole(data, params.slug, 'organizer');
	return { bundle, shareLink: data.locked ? null : data.volunteerLink };
};
