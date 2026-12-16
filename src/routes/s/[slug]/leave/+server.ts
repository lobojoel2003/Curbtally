import { redirect } from '@sveltejs/kit';
import { clearAccessCookie } from '$lib/server/access';
import type { RequestHandler } from './$types';

/** Forgets this study's key on this device. */
export const POST: RequestHandler = async ({ params, cookies }) => {
	clearAccessCookie(cookies, params.slug);
	redirect(303, `/s/${params.slug}`);
};
