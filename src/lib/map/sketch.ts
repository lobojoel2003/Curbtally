// A small drawing tool for MapLibre: click to add points, click the last
// point (or double-click) to finish a line, click the first point to close a
// polygon. Once drawn, the shape stays editable: drag a vertex to move it,
// drag a midpoint to add one, right-click a vertex to remove it.

import type {
	GeoJSONSource,
	Map as MlMap,
	MapLayerMouseEvent,
	MapLayerTouchEvent,
	MapMouseEvent,
	MapTouchEvent
} from 'maplibre-gl';
import type { LineString, Polygon, Position } from '../types';

export type SketchKind = 'line' | 'polygon';

export interface SketchOptions {
	kind: SketchKind;
	/** Existing vertices to edit. For polygons, the ring without its closing point. */
	initial?: Position[];
	color?: string;
	onChange?: (geom: LineString | Polygon | null) => void;
	onFinish?: (geom: LineString | Polygon) => void;
	onCancel?: () => void;
}

const SRC = 'sketch';
const LAYERS = ['sketch-fill', 'sketch-line', 'sketch-mid', 'sketch-vertex'] as const;
const HIT_PX = 12;

type Feature = {
	type: 'Feature';
	geometry: { type: string; coordinates: unknown };
	properties: Record<string, unknown>;
};

export class Sketch {
	private coords: Position[];
	private cursor: Position | null = null;
	private mode: 'draw' | 'edit';
	private dragIndex: number | null = null;
	private readonly unbind: (() => void)[] = [];

	constructor(
		private readonly map: MlMap,
		private readonly opts: SketchOptions
	) {
		this.coords = (opts.initial ?? []).map((p) => [p[0], p[1]] as Position);
		this.mode = this.coords.length >= this.minPoints ? 'edit' : 'draw';
		this.install();
		this.render();
	}

	get kind() {
		return this.opts.kind;
	}

	get drawing() {
		return this.mode === 'draw';
	}

	get pointCount() {
		return this.coords.length;
	}

	private get minPoints() {
		return this.opts.kind === 'line' ? 2 : 3;
	}

	geometry(): LineString | Polygon | null {
		if (this.coords.length < this.minPoints) return null;
		const c = this.coords.map((p) => [round(p[0]), round(p[1])] as Position);
		return this.opts.kind === 'line'
			? { type: 'LineString', coordinates: c }
			: { type: 'Polygon', coordinates: [[...c, c[0]]] };
	}

	undo() {
		if (this.mode !== 'draw' || !this.coords.length) return;
		this.coords.pop();
		this.changed();
	}

	finish(): boolean {
		const geom = this.geometry();
		if (!geom) return false;
		this.mode = 'edit';
		this.cursor = null;
		this.map.getCanvas().style.cursor = '';
		this.render();
		this.opts.onFinish?.(geom);
		return true;
	}

	cancel() {
		this.opts.onCancel?.();
	}

	destroy() {
		for (const off of this.unbind.splice(0)) off();
		for (const id of [...LAYERS].reverse()) if (this.map.getLayer(id)) this.map.removeLayer(id);
		if (this.map.getSource(SRC)) this.map.removeSource(SRC);
		this.map.getCanvas().style.cursor = '';
		this.map.dragPan.enable();
		this.map.doubleClickZoom.enable();
	}

	// ----------------------------------------------------------- internals

	private changed() {
		this.render();
		this.opts.onChange?.(this.geometry());
	}

	private install() {
		const map = this.map;
		const color = this.opts.color ?? '#f2b705';
		map.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
		map.addLayer({
			id: 'sketch-fill',
			type: 'fill',
			source: SRC,
			filter: ['==', ['get', 'role'], 'shape-fill'],
			paint: { 'fill-color': color, 'fill-opacity': 0.18 }
		});
		map.addLayer({
			id: 'sketch-line',
			type: 'line',
			source: SRC,
			filter: ['==', ['get', 'role'], 'shape'],
			layout: { 'line-cap': 'round', 'line-join': 'round' },
			paint: { 'line-color': color, 'line-width': 4 }
		});
		map.addLayer({
			id: 'sketch-mid',
			type: 'circle',
			source: SRC,
			filter: ['==', ['get', 'role'], 'mid'],
			paint: {
				'circle-radius': 4.5,
				'circle-color': '#ffffff',
				'circle-stroke-color': color,
				'circle-stroke-width': 2,
				'circle-opacity': 0.9
			}
		});
		map.addLayer({
			id: 'sketch-vertex',
			type: 'circle',
			source: SRC,
			filter: ['==', ['get', 'role'], 'vertex'],
			paint: {
				'circle-radius': ['case', ['get', 'first'], 7.5, 6],
				'circle-color': color,
				'circle-stroke-color': '#10212b',
				'circle-stroke-width': 2
			}
		});
		map.doubleClickZoom.disable();
		if (this.mode === 'draw') map.getCanvas().style.cursor = 'crosshair';

		const on = <T>(type: string, layerOrFn: string | ((e: T) => void), fn?: (e: T) => void) => {
			if (typeof layerOrFn === 'string') {
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				map.on(type as any, layerOrFn, fn as any);
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				this.unbind.push(() => map.off(type as any, layerOrFn, fn as any));
			} else {
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				map.on(type as any, layerOrFn as any);
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				this.unbind.push(() => map.off(type as any, layerOrFn as any));
			}
		};

		on<MapMouseEvent>('click', (e) => this.onClick(e));
		on<MapMouseEvent>('mousemove', (e) => this.onMove([e.lngLat.lng, e.lngLat.lat]));
		on<MapTouchEvent>('touchmove', (e) => {
			if (this.dragIndex != null) {
				e.preventDefault();
				this.onMove([e.lngLat.lng, e.lngLat.lat]);
			}
		});
		on<MapMouseEvent>('mouseup', () => this.endDrag());
		on<MapTouchEvent>('touchend', () => this.endDrag());
		on<MapLayerMouseEvent>('mousedown', 'sketch-vertex', (e) => this.startDrag(e, false));
		on<MapLayerTouchEvent>('touchstart', 'sketch-vertex', (e) => this.startDrag(e, false));
		on<MapLayerMouseEvent>('mousedown', 'sketch-mid', (e) => this.startDrag(e, true));
		on<MapLayerTouchEvent>('touchstart', 'sketch-mid', (e) => this.startDrag(e, true));
		on<MapLayerMouseEvent>('contextmenu', 'sketch-vertex', (e) => this.removeVertex(e));
		on<MapLayerMouseEvent>('mouseenter', 'sketch-vertex', () => this.hoverCursor(true));
		on<MapLayerMouseEvent>('mouseleave', 'sketch-vertex', () => this.hoverCursor(false));
		on<MapLayerMouseEvent>('mouseenter', 'sketch-mid', () => this.hoverCursor(true));
		on<MapLayerMouseEvent>('mouseleave', 'sketch-mid', () => this.hoverCursor(false));

		const onKey = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement | null;
			if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
			if (e.key === 'Escape') this.cancel();
			else if (e.key === 'Enter' && this.mode === 'draw') this.finish();
			else if ((e.key === 'Backspace' || e.key === 'Delete') && this.mode === 'draw') {
				e.preventDefault();
				this.undo();
			}
		};
		window.addEventListener('keydown', onKey);
		this.unbind.push(() => window.removeEventListener('keydown', onKey));
	}

	private hoverCursor(over: boolean) {
		if (this.mode === 'edit' && this.dragIndex == null)
			this.map.getCanvas().style.cursor = over ? 'grab' : '';
	}

	private nearVertex(point: { x: number; y: number }, index: number) {
		const v = this.coords[index];
		if (!v) return false;
		const p = this.map.project(v);
		return Math.hypot(p.x - point.x, p.y - point.y) <= HIT_PX;
	}

	private onClick(e: MapMouseEvent) {
		if (this.mode !== 'draw') return;
		const n = this.coords.length;
		if (this.opts.kind === 'polygon' && n >= 3 && this.nearVertex(e.point, 0)) {
			this.finish();
			return;
		}
		if (n >= this.minPoints && this.nearVertex(e.point, n - 1)) {
			this.finish();
			return;
		}
		if (n && this.nearVertex(e.point, n - 1)) return;
		this.coords.push([e.lngLat.lng, e.lngLat.lat]);
		this.changed();
	}

	private onMove(p: Position) {
		if (this.dragIndex != null) {
			this.coords[this.dragIndex] = p;
			this.render();
			return;
		}
		if (this.mode === 'draw') {
			this.cursor = p;
			this.render();
		}
	}

	private startDrag(e: MapLayerMouseEvent | MapLayerTouchEvent, mid: boolean) {
		if (this.mode !== 'edit') return;
		if ('originalEvent' in e && 'button' in e.originalEvent && e.originalEvent.button !== 0) return;
		const f = e.features?.[0];
		if (!f) return;
		e.preventDefault();
		const i = Number(f.properties?.i);
		if (mid) {
			this.coords.splice(i + 1, 0, [e.lngLat.lng, e.lngLat.lat]);
			this.dragIndex = i + 1;
		} else this.dragIndex = i;
		this.map.dragPan.disable();
		this.map.getCanvas().style.cursor = 'grabbing';
		this.render();
	}

	private endDrag() {
		if (this.dragIndex == null) return;
		this.dragIndex = null;
		this.map.dragPan.enable();
		this.map.getCanvas().style.cursor = '';
		this.changed();
	}

	private removeVertex(e: MapLayerMouseEvent) {
		if (this.mode !== 'edit') return;
		e.preventDefault();
		const i = Number(e.features?.[0]?.properties?.i);
		if (Number.isInteger(i) && this.coords.length > this.minPoints) {
			this.coords.splice(i, 1);
			this.changed();
		}
	}

	private render() {
		const src = this.map.getSource(SRC) as GeoJSONSource | undefined;
		if (!src) return;
		const features: Feature[] = [];
		const pts = this.mode === 'draw' && this.cursor ? [...this.coords, this.cursor] : this.coords;
		if (this.opts.kind === 'polygon' && pts.length >= 3)
			features.push({
				type: 'Feature',
				geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] },
				properties: { role: 'shape-fill' }
			});
		if (pts.length >= 2) {
			const line =
				this.opts.kind === 'polygon' && (this.mode === 'edit' || pts.length >= 3)
					? [...pts, pts[0]]
					: pts;
			features.push({
				type: 'Feature',
				geometry: { type: 'LineString', coordinates: line },
				properties: { role: 'shape' }
			});
		}
		this.coords.forEach((p, i) =>
			features.push({
				type: 'Feature',
				geometry: { type: 'Point', coordinates: p },
				properties: {
					role: 'vertex',
					i,
					first: this.opts.kind === 'polygon' && i === 0 && this.mode === 'draw'
				}
			})
		);
		if (this.mode === 'edit') {
			const ring = this.opts.kind === 'polygon' ? [...this.coords, this.coords[0]] : this.coords;
			for (let i = 0; i < ring.length - 1; i++)
				features.push({
					type: 'Feature',
					geometry: {
						type: 'Point',
						coordinates: [(ring[i][0] + ring[i + 1][0]) / 2, (ring[i][1] + ring[i + 1][1]) / 2]
					},
					properties: { role: 'mid', i }
				});
		}
		src.setData({ type: 'FeatureCollection', features } as GeoJSON.FeatureCollection);
	}
}

const round = (v: number) => Math.round(v * 1e7) / 1e7;
