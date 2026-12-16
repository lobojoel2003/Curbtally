import type { StyleSpecification } from 'maplibre-gl';
import { env } from '$env/dynamic/public';

export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION =
	'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

/**
 * The basemap. A full MapLibre style URL wins when configured; otherwise a
 * raster tile template (OpenStreetMap by default), desaturated so the
 * occupancy colours drawn on top carry the map.
 */
export function baseStyle(): StyleSpecification | string {
	if (env.PUBLIC_MAP_STYLE_URL) return env.PUBLIC_MAP_STYLE_URL;
	return {
		version: 8,
		sources: {
			basemap: {
				type: 'raster',
				tiles: [env.PUBLIC_TILE_URL || OSM_TILES],
				tileSize: 256,
				maxzoom: 19,
				attribution: env.PUBLIC_TILE_ATTRIBUTION || OSM_ATTRIBUTION
			}
		},
		layers: [
			{ id: 'background', type: 'background', paint: { 'background-color': '#eceeeb' } },
			{
				id: 'basemap',
				type: 'raster',
				source: 'basemap',
				paint: { 'raster-saturation': -0.8, 'raster-contrast': -0.08, 'raster-opacity': 0.92 }
			}
		]
	};
}
