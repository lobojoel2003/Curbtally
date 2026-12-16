// Tiny fetch wrapper for the JSON API: throws an Error carrying the server's
// message so forms can show it as is.

export class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message);
	}
}

export async function api<T = unknown>(
	path: string,
	init: { method?: string; body?: unknown; raw?: BodyInit } = {}
): Promise<T> {
	const res = await fetch(path, {
		method: init.method ?? (init.body !== undefined || init.raw !== undefined ? 'POST' : 'GET'),
		headers: init.raw !== undefined ? undefined : { 'content-type': 'application/json' },
		body: init.raw ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
		credentials: 'same-origin'
	});
	if (res.status === 204) return undefined as T;
	const text = await res.text();
	let data: unknown = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = null;
	}
	if (!res.ok) {
		const message =
			(data as { message?: string } | null)?.message ?? `Request failed (${res.status})`;
		throw new ApiError(message, res.status);
	}
	return data as T;
}
