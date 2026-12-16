import { env } from '$env/dynamic/public';
import type { BBox } from './geo';

export interface Place {
	name: string;
	bbox: BBox;
}

/**
 * Looks a place up with Nominatim (or the configured geocoder) so organizers
 * can jump to their town. Only called on an explicit search, never per
 * keystroke, which keeps within Nominatim's usage policy.
 */
export async function findPlace(query: string): Promise<Place[]> {
	const base = env.PUBLIC_GEOCODER_URL || 'https://nominatim.openstreetmap.org/search';
	const url = `${base}?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`;
	const res = await fetch(url, { headers: { accept: 'application/json' } });
	if (!res.ok) throw new Error('Place search is unavailable right now.');
	const rows = (await res.json()) as {
		display_name: string;
		boundingbox: [string, string, string, string];
	}[];
	return rows.map((r) => ({
		name: r.display_name,
		bbox: [
			Number(r.boundingbox[2]),
			Number(r.boundingbox[0]),
			Number(r.boundingbox[3]),
			Number(r.boundingbox[1])
		]
	}));
}
