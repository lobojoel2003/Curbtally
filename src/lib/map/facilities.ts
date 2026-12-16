// Renders block faces and lots on a MapLibre map from plain feature data, so
// every page (editor, counter, dashboard) draws them the same way.

import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import type { Facility, Polygon } from '../types';

export interface FacilityStyle {
	color: string;
	/** Solid when true; dashed grey-ish when false. */
	counted: boolean;
	selected?: boolean;
}

const SRC = 'facilities';
const AREA = 'study-area';

const width = (base: number) =>
	[
		'interpolate',
		['exponential', 1.6],
		['zoom'],
		13,
		base * 0.35,
		16,
		base,
		19,
		base * 2.6
	] as unknown as number;

export function installFacilityLayers(map: MlMap) {
	if (map.getSource(SRC)) return;
	map.addSource(AREA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
	map.addLayer({
		id: 'area-fill',
		type: 'fill',
		source: AREA,
		paint: { 'fill-color': '#10212b', 'fill-opacity': 0.04 }
	});
	map.addLayer({
		id: 'area-line',
		type: 'line',
		source: AREA,
		paint: {
			'line-color': '#10212b',
			'line-width': 1.5,
			'line-dasharray': [3, 2],
			'line-opacity': 0.55
		}
	});
	map.addSource(SRC, {
		type: 'geojson',
		data: { type: 'FeatureCollection', features: [] },
		promoteId: 'id'
	});
	map.addLayer({
		id: 'fac-lot-fill',
		type: 'fill',
		source: SRC,
		filter: ['==', ['get', 'kind'], 'lot'],
		paint: {
			'fill-color': ['get', 'color'],
			'fill-opacity': ['case', ['get', 'counted'], 0.72, 0.22]
		}
	});
	map.addLayer({
		id: 'fac-lot-line',
		type: 'line',
		source: SRC,
		filter: ['==', ['get', 'kind'], 'lot'],
		paint: {
			'line-color': ['case', ['get', 'selected'], '#f2b705', '#ffffff'],
			'line-width': ['case', ['get', 'selected'], 3.5, 1.2]
		}
	});
	map.addLayer({
		id: 'fac-curb-selected',
		type: 'line',
		source: SRC,
		filter: ['all', ['==', ['get', 'kind'], 'curb'], ['get', 'selected']],
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-color': '#f2b705', 'line-width': width(14) }
	});
	map.addLayer({
		id: 'fac-curb-casing',
		type: 'line',
		source: SRC,
		filter: ['all', ['==', ['get', 'kind'], 'curb'], ['get', 'counted']],
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-color': '#ffffff', 'line-width': width(9) }
	});
	map.addLayer({
		id: 'fac-curb',
		type: 'line',
		source: SRC,
		filter: ['all', ['==', ['get', 'kind'], 'curb'], ['get', 'counted']],
		layout: { 'line-cap': 'round', 'line-join': 'round' },
		paint: { 'line-color': ['get', 'color'], 'line-width': width(6) }
	});
	map.addLayer({
		id: 'fac-curb-uncounted',
		type: 'line',
		source: SRC,
		filter: ['all', ['==', ['get', 'kind'], 'curb'], ['!', ['get', 'counted']]],
		layout: { 'line-join': 'round' },
		paint: { 'line-color': ['get', 'color'], 'line-width': width(4), 'line-dasharray': [1.2, 1] }
	});
	map.addLayer({
		id: 'fac-hit',
		type: 'line',
		source: SRC,
		filter: ['==', ['get', 'kind'], 'curb'],
		paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 22 }
	});
}

export function setStudyArea(map: MlMap, area: Polygon | null) {
	const src = map.getSource(AREA) as GeoJSONSource | undefined;
	src?.setData({
		type: 'FeatureCollection',
		features: area ? [{ type: 'Feature', geometry: area, properties: {} }] : []
	} as GeoJSON.FeatureCollection);
}

export function setFacilities(
	map: MlMap,
	facilities: Facility[],
	styleFor: (f: Facility) => FacilityStyle,
	hidden: Set<string> = new Set()
) {
	const src = map.getSource(SRC) as GeoJSONSource | undefined;
	if (!src) return;
	src.setData({
		type: 'FeatureCollection',
		features: facilities
			.filter((f) => !hidden.has(f.id))
			.map((f) => {
				const s = styleFor(f);
				return {
					type: 'Feature',
					id: f.id,
					geometry: f.geom,
					properties: {
						id: f.id,
						kind: f.kind,
						color: s.color,
						counted: s.counted,
						selected: !!s.selected
					}
				};
			})
	} as GeoJSON.FeatureCollection);
}

/** Calls back with the id of a clicked face or lot. Returns an unsubscribe function. */
export function onFacilityClick(map: MlMap, handler: (id: string, e: MapLayerMouseEvent) => void) {
	const layers = ['fac-hit', 'fac-lot-fill'];
	const click = (e: MapLayerMouseEvent) => {
		const id = e.features?.[0]?.properties?.id;
		if (typeof id === 'string') handler(id, e);
	};
	const enter = () => (map.getCanvas().style.cursor = 'pointer');
	const leave = () => (map.getCanvas().style.cursor = '');
	for (const l of layers) {
		map.on('click', l, click);
		map.on('mouseenter', l, enter);
		map.on('mouseleave', l, leave);
	}
	return () => {
		for (const l of layers) {
			map.off('click', l, click);
			map.off('mouseenter', l, enter);
			map.off('mouseleave', l, leave);
		}
	};
}
