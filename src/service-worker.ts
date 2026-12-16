/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Offline support. The app shell is precached; study pages and their data
// are network-first with a cached fallback, so a volunteer who opened the
// count screen once can reopen it with no signal; map tiles seen while online
// are kept for offline use. Counts themselves live in IndexedDB (see
// src/lib/offline/outbox.ts), never in this cache.

import { build, files, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const APP_CACHE = `curbtally-app-${version}`;
const PAGE_CACHE = 'curbtally-pages-v1';
const TILE_CACHE = 'curbtally-tiles-v1';
const MAX_TILES = 3000;
const PRECACHE = [...build, ...files];
const precached = new Set(PRECACHE);

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(APP_CACHE)
			.then((cache) => cache.addAll(PRECACHE))
			.then(() => sw.skipWaiting())
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys())
				if (key.startsWith('curbtally-app-') && key !== APP_CACHE) await caches.delete(key);
			await sw.clients.claim();
		})()
	);
});

const isTile = (url: URL) =>
	/\/\d+\/\d+\/\d+(@2x)?\.(png|jpg|jpeg|webp|pbf|mvt)$/.test(url.pathname);

async function networkFirst(request: Request): Promise<Response> {
	const cache = await caches.open(PAGE_CACHE);
	try {
		const response = await fetch(request);
		if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
		return response;
	} catch (err) {
		const cached = await cache.match(request);
		if (cached) return cached;
		throw err;
	}
}

async function trimTiles(cache: Cache) {
	const keys = await cache.keys();
	for (const key of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(key);
}

async function cacheFirstTile(request: Request): Promise<Response> {
	const cache = await caches.open(TILE_CACHE);
	const cached = await cache.match(request);
	if (cached) return cached;
	const response = await fetch(request);
	if (response.ok || response.type === 'opaque') {
		await cache.put(request, response.clone());
		if (Math.random() < 0.02) trimTiles(cache);
	}
	return response;
}

sw.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);

	if (url.origin !== sw.location.origin) {
		if (isTile(url)) event.respondWith(cacheFirstTile(request));
		return;
	}

	if (precached.has(url.pathname)) {
		event.respondWith(caches.match(url.pathname).then((r) => r ?? fetch(request)));
		return;
	}

	const path = url.pathname;
	// Never cache share links, downloads or the health check.
	if (/^\/s\/[^/]+\/(k\/|unlock|leave|report\.pdf|data\/)/.test(path) || path === '/api/health')
		return;

	const studyPage = path.startsWith('/s/');
	const studyApi = /^\/api\/s\/[^/]+(\/counts)?$/.test(path);
	if (request.mode === 'navigate' || studyPage || studyApi || path.endsWith('/__data.json')) {
		event.respondWith(networkFirst(request));
	}
});
