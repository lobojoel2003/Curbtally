import { getSql } from '$lib/server/db';
import { listPublishedStudies, type StudyListing } from '$lib/server/repo';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	let studies: StudyListing[] = [];
	try {
		studies = await listPublishedStudies(getSql());
	} catch (err) {
		console.error('Could not list studies', err);
	}
	return { studies };
};
