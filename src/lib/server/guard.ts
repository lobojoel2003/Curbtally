import { error, redirect } from '@sveltejs/kit';
import { roleAtLeast } from './access';
import type { Role, StudyBundle } from '../types';

type LayoutData = { locked: true; slug: string } | { locked: false; bundle: StudyBundle };

/**
 * For pages below /s/[slug]: sends people without any access back to the
 * study page (which offers the unlock form) and refuses roles that are too low.
 */
export function requirePageRole(data: LayoutData, slug: string, needed: Role): StudyBundle {
	if (data.locked) redirect(303, `/s/${slug}`);
	if (!roleAtLeast(data.bundle.role, needed))
		error(
			403,
			needed === 'organizer'
				? 'This page needs the organizer link.'
				: 'This page needs the volunteer link.'
		);
	return data.bundle;
}
