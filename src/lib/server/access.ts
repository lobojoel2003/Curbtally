// Capability links instead of accounts: whoever holds the organizer key can
// set the study up, whoever holds the volunteer key can enter counts, and a
// published study is readable by anyone. Keys travel in an httpOnly cookie
// per study (set by the /s/[slug]/k/[key] link) or a Bearer header.

import { error, type Cookies, type RequestEvent } from '@sveltejs/kit';
import type { Role } from '../types';
import { getSql } from './db';
import { keyMatches, keyMatchesHash } from './keys';
import { getStudy, type StudyRecord } from './repo';

const RANK: Record<Role, number> = { viewer: 0, volunteer: 1, organizer: 2 };

export function roleAtLeast(role: Role | null, needed: Role): boolean {
	return role != null && RANK[role] >= RANK[needed];
}

export const cookieName = (slug: string) => `ct_${slug}`;

export function roleForKey(study: StudyRecord, key: string | null | undefined): Role | null {
	if (key) {
		if (keyMatchesHash(key, study.organizerKeyHash)) return 'organizer';
		if (keyMatches(key, study.volunteerKey)) return 'volunteer';
	}
	return null;
}

export function resolveRole(study: StudyRecord, key: string | null | undefined): Role | null {
	return roleForKey(study, key) ?? (study.published ? 'viewer' : null);
}

export function keyFrom(event: Pick<RequestEvent, 'request' | 'cookies'>, slug: string) {
	const auth = event.request.headers.get('authorization');
	const bearer = auth?.match(/^Bearer\s+(\S+)$/i)?.[1];
	return bearer ?? event.cookies.get(cookieName(slug)) ?? null;
}

export function setAccessCookie(cookies: Cookies, slug: string, key: string, url: URL) {
	cookies.set(cookieName(slug), key, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: process.env.COOKIE_SECURE === 'true' || url.protocol === 'https:',
		maxAge: 60 * 60 * 24 * 365
	});
}

export function clearAccessCookie(cookies: Cookies, slug: string) {
	cookies.delete(cookieName(slug), { path: '/' });
}

export interface StudyAccess {
	study: StudyRecord;
	role: Role | null;
}

export async function studyAccess(
	event: Pick<RequestEvent, 'request' | 'cookies' | 'params'>,
	slug = event.params.slug as string
): Promise<StudyAccess> {
	const study = await getStudy(getSql(), slug);
	if (!study) error(404, 'Study not found');
	return { study, role: resolveRole(study, keyFrom(event, slug)) };
}

/** Loads the study and fails with 403 unless the caller holds at least `needed`. */
export async function requireRole(
	event: Pick<RequestEvent, 'request' | 'cookies' | 'params'>,
	needed: Role
): Promise<StudyAccess & { role: Role }> {
	const access = await studyAccess(event);
	if (!roleAtLeast(access.role, needed))
		error(
			403,
			needed === 'organizer'
				? 'This needs the organizer link.'
				: needed === 'volunteer'
					? 'This needs the volunteer or organizer link.'
					: 'This study is private.'
		);
	return access as StudyAccess & { role: Role };
}
