<script lang="ts">
	import 'maplibre-gl/dist/maplibre-gl.css';
	import type { Map as MlMap } from 'maplibre-gl';
	import { onMount } from 'svelte';
	import type { BBox } from '$lib/geo';
	import { baseStyle } from '$lib/map/style';

	interface Props {
		bounds?: BBox | null;
		center?: [number, number];
		zoom?: number;
		geolocate?: boolean;
		imperial?: boolean;
		label?: string;
		class?: string;
		onready?: (map: MlMap) => void;
	}

	let {
		bounds = null,
		center = [-96, 39.5],
		zoom = 3.4,
		geolocate = false,
		imperial = true,
		label = 'Map',
		class: className = '',
		onready
	}: Props = $props();

	let container: HTMLDivElement;
	let failed = $state(false);

	onMount(() => {
		let map: MlMap | undefined;
		let disposed = false;
		(async () => {
			const { default: maplibregl } = await import('maplibre-gl');
			if (disposed) return;
			try {
				map = new maplibregl.Map({
					container,
					style: baseStyle(),
					center,
					zoom,
					maxZoom: 20,
					attributionControl: { compact: true },
					fadeDuration: 0
				});
			} catch {
				failed = true;
				return;
			}
			map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
			if (geolocate)
				map.addControl(
					new maplibregl.GeolocateControl({
						trackUserLocation: true,
						positionOptions: { enableHighAccuracy: true }
					}),
					'top-right'
				);
			map.addControl(
				new maplibregl.ScaleControl({ unit: imperial ? 'imperial' : 'metric', maxWidth: 110 }),
				'bottom-left'
			);
			if (bounds) map.fitBounds(bounds, { padding: 48, animate: false, maxZoom: 18.5 });
			map.on('load', () => onready?.(map as MlMap));
		})();
		return () => {
			disposed = true;
			map?.remove();
		};
	});
</script>

<div class="map {className}" bind:this={container} role="region" aria-label={label}>
	{#if failed}
		<p class="fallback">
			The map needs WebGL, which this browser has turned off. Everything else still works.
		</p>
	{/if}
</div>

<style>
	.map {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 280px;
		background: #eceeeb;
		border-radius: inherit;
		overflow: hidden;
	}
	.fallback {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		padding: 24px;
		text-align: center;
		color: var(--muted);
	}
</style>
