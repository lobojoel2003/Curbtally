import { error, type Handle } from '@sveltejs/kit';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const handle: Handle = async ({ event, resolve }) => {
	// JSON endpoints rely on SameSite cookies; also refuse cross-site writes
	// outright when the browser tells us where the request came from.
	if (!SAFE_METHODS.has(event.request.method) && event.url.pathname.startsWith('/api/')) {
		const origin = event.request.headers.get('origin');
		if (origin && origin !== event.url.origin) error(403, 'Cross-site request refused');
	}

	const response = await resolve(event);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
	response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	if (event.url.pathname.startsWith('/api/') && !response.headers.has('cache-control'))
		response.headers.set('Cache-Control', 'no-store');
	return response;
};
