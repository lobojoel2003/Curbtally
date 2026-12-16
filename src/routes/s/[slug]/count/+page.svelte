<script lang="ts">
	import type { Map as MlMap } from 'maplibre-gl';
	import { onMount, untrack } from 'svelte';
	import { api } from '$lib/api';
	import MapView from '$lib/components/MapView.svelte';
	import { bboxOf } from '$lib/geo';
	import {
		installFacilityLayers,
		onFacilityClick,
		setFacilities,
		setStudyArea
	} from '$lib/map/facilities';
	import { makeClock, mergeSweep, type PendingCount } from '$lib/offline/merge';
	import { flush, pendingCounts, queueCount } from '$lib/offline/outbox';
	import { occupancyColor } from '$lib/scale';
	import { durationLabel, formatDate, formatDateShort, formatTime } from '$lib/time';
	import type { Count, Facility, Sweep } from '$lib/types';

	let { data } = $props();
	const bundle = $derived(data.bundle);
	const study = $derived(bundle.study);
	const slug = untrack(() => data.bundle.study.slug);
	const tz = $derived(study.timezone);
	const facilities = $derived(bundle.facilities.filter((f) => f.spaces > 0));
	const sweeps = $derived([...bundle.sweeps].sort((a, b) => a.startsAt.localeCompare(b.startsAt)));

	const nextTimestamp = makeClock();
	let serverCounts = $state<Count[]>(untrack(() => data.bundle.counts));
	let local = $state<PendingCount[]>([]);
	let sweepId = $state<string | null>(null);
	let counter = $state('');
	let route = $state('');
	let hideCounted = $state(false);
	let view = $state<'list' | 'map'>('list');
	let online = $state(true);
	let syncing = $state(false);
	let lastSync = $state<Date | null>(null);
	let problem = $state<string | null>(null);
	let focusId = $state<string | null>(null);
	let map = $state<MlMap | null>(null);
	let editing = $state<string | null>(null);

	const sweep = $derived(sweeps.find((s) => s.id === sweepId) ?? null);
	const cells = $derived(sweepId ? mergeSweep(sweepId, serverCounts, local) : new Map());
	const routes = $derived([...new Set(facilities.map((f) => f.route).filter(Boolean))].sort());
	const pendingCount = $derived(local.length);
	const visible = $derived(
		facilities.filter(
			(f) => (!route || f.route === route) && (!hideCounted || cells.get(f.id)?.occupied == null)
		)
	);
	const progress = $derived.by(() => {
		const scope = facilities.filter((f) => !route || f.route === route);
		const done = scope.filter((f) => cells.get(f.id)?.occupied != null).length;
		return { done, total: scope.length };
	});

	function pickDefaultSweep(list: Sweep[]): string | null {
		const open = list.filter((s) => !s.locked);
		const pool = open.length ? open : list;
		if (!pool.length) return null;
		const now = Date.now();
		// The sweep that started most recently (within 3 hours), else the next one, else the last.
		const started = pool.filter((s) => Date.parse(s.startsAt) <= now + 15 * 60_000);
		const recent = started[started.length - 1];
		if (recent && now - Date.parse(recent.startsAt) < 3 * 3600_000) return recent.id;
		const upcoming = pool.find((s) => Date.parse(s.startsAt) > now);
		return (upcoming ?? pool[pool.length - 1]).id;
	}

	onMount(() => {
		online = navigator.onLine;
		counter = localStorage.getItem('curbtally:counter') ?? '';
		const saved = localStorage.getItem(`curbtally:sweep:${slug}`);
		sweepId = saved && sweeps.some((s) => s.id === saved) ? saved : pickDefaultSweep(sweeps);
		pendingCounts(slug)
			.then((p) => (local = p))
			.then(() => sync());

		const goOnline = () => {
			online = true;
			sync();
		};
		const goOffline = () => (online = false);
		const onVisible = () => document.visibilityState === 'visible' && sync();
		window.addEventListener('online', goOnline);
		window.addEventListener('offline', goOffline);
		document.addEventListener('visibilitychange', onVisible);
		const timer = setInterval(() => sync(true), 20_000);
		return () => {
			window.removeEventListener('online', goOnline);
			window.removeEventListener('offline', goOffline);
			document.removeEventListener('visibilitychange', onVisible);
			clearInterval(timer);
		};
	});

	$effect(() => {
		if (sweepId) localStorage.setItem(`curbtally:sweep:${slug}`, sweepId);
	});
	$effect(() => {
		localStorage.setItem('curbtally:counter', counter);
	});

	let syncTimer: ReturnType<typeof setTimeout> | undefined;
	function scheduleSync() {
		clearTimeout(syncTimer);
		syncTimer = setTimeout(() => sync(), 1200);
	}

	async function sync(refresh = false) {
		if (syncing || !navigator.onLine) return;
		syncing = true;
		try {
			const res = await flush(slug, (counts) => api(`/api/s/${slug}/counts`, { body: { counts } }));
			local = await pendingCounts(slug);
			if (res.rejected.length)
				problem = `${res.rejected.length} ${res.rejected.length === 1 ? 'count was' : 'counts were'} refused because the sweep is locked or the face was removed.`;
			if (res.sent || refresh || !lastSync)
				serverCounts = await api<Count[]>(`/api/s/${slug}/counts`);
			lastSync = new Date();
			online = true;
		} catch {
			// Offline or the server is unreachable: everything stays queued on the phone.
		} finally {
			syncing = false;
		}
	}

	async function record(f: Facility, occupied: number | null) {
		if (!sweep || sweep.locked) return;
		const value = occupied == null ? null : Math.max(0, Math.min(5000, Math.round(occupied)));
		const saved = await queueCount({
			slug,
			sweepId: sweep.id,
			facilityId: f.id,
			occupied: value,
			counter: counter.trim(),
			countedAt: nextTimestamp()
		});
		local = [...local.filter((p) => p.key !== saved.key), saved];
		if ('vibrate' in navigator) navigator.vibrate?.(8);
		scheduleSync();
	}

	const valueOf = (f: Facility) => cells.get(f.id)?.occupied ?? null;
	const bump = (f: Facility, d: number) => record(f, Math.max(0, (valueOf(f) ?? 0) + d));

	// Map view: frame the faces to count rather than the whole study area.
	const TO_COUNT = '#f2b705';
	const bounds = untrack(
		() => bboxOf(data.bundle.facilities.map((f) => f.geom)) ?? bboxOf([data.bundle.study.area])
	);
	$effect(() => {
		if (!map) return;
		const c = cells;
		setFacilities(map, facilities, (f) => {
			const v = c.get(f.id)?.occupied;
			return {
				// Still to count: curb-paint yellow, so the to-do list stands out on the map.
				color: v == null ? TO_COUNT : occupancyColor(f.spaces > 0 ? v / f.spaces : null),
				counted: v != null,
				selected: f.id === focusId
			};
		});
		setStudyArea(map, study.area);
	});
	function ready(m: MlMap) {
		installFacilityLayers(m);
		onFacilityClick(m, (id) => (focusId = id));
		map = m;
	}
	// The map is created while hidden, so size and frame it the first time it is shown.
	let framed = false;
	$effect(() => {
		if (view !== 'map' || !map) return;
		const m = map;
		setTimeout(() => {
			m.resize();
			if (!framed && bounds) m.fitBounds(bounds, { padding: 24, animate: false, maxZoom: 18 });
			framed = true;
			m.getContainer().closest('.map-wrap')?.scrollIntoView({ block: 'end' });
		}, 0);
	});
	const focused = $derived(facilities.find((f) => f.id === focusId) ?? null);

	const syncLabel = $derived(
		!online
			? pendingCount
				? `Offline · ${pendingCount} saved on this phone`
				: 'Offline'
			: syncing
				? 'Syncing…'
				: pendingCount
					? `${pendingCount} waiting to sync`
					: 'All counts synced'
	);
</script>

{#snippet controls(f: Facility)}
	{@const v = valueOf(f)}
	{@const cell = cells.get(f.id)}
	<div class="controls" class:done={v != null}>
		{#if v == null}
			<button
				class="big alt"
				onclick={() => record(f, 0)}
				disabled={!sweep || sweep.locked}
				aria-label={`${f.label}: none parked`}>Empty</button
			>
			<span class="value muted">–</span>
			<button
				class="big plus"
				onclick={() => record(f, 1)}
				disabled={!sweep || sweep.locked}
				aria-label={`${f.label}: add one`}>+</button
			>
		{:else}
			<button
				class="big"
				onclick={() => bump(f, -1)}
				disabled={!sweep || sweep.locked || v === 0}
				aria-label={`${f.label}: remove one`}>−</button
			>
			{#if editing === f.id}
				<input
					class="value-input tabular"
					type="number"
					inputmode="numeric"
					min="0"
					max="5000"
					value={v}
					aria-label={`${f.label}: vehicles parked`}
					onchange={(e) => record(f, Number((e.currentTarget as HTMLInputElement).value))}
					onblur={() => (editing = null)}
				/>
			{:else}
				<button
					class="value tabular"
					onclick={() => (editing = f.id)}
					title="Type a number"
					aria-label={`${f.label}: ${v} parked, tap to type`}
				>
					{v}
					<small>{f.spaces ? `${Math.round((v / f.spaces) * 100)}%` : ''}</small>
				</button>
			{/if}
			<button
				class="big plus"
				onclick={() => bump(f, 1)}
				disabled={!sweep || sweep.locked}
				aria-label={`${f.label}: add one`}>+</button
			>
		{/if}
	</div>
	{#if cell}
		<div class="cell-meta small muted">
			{cell.pending ? 'Saved on this phone' : 'Synced'}{cell.counter ? ` · ${cell.counter}` : ''}
			{#if v != null && !sweep?.locked}
				· <button class="linkish" onclick={() => record(f, null)}>clear</button>
			{/if}
		</div>
	{/if}
{/snippet}

<div class="count-page">
	<div class="topbar">
		<div class="sweep-pick">
			<select bind:value={sweepId} aria-label="Sweep">
				{#each sweeps as s (s.id)}
					<option value={s.id}
						>{formatDateShort(s.startsAt, tz)} · {formatTime(s.startsAt, tz)}{s.locked
							? ' (locked)'
							: ''}</option
					>
				{/each}
			</select>
		</div>
		<span
			class="sync"
			class:offline={!online}
			class:pending={pendingCount > 0}
			role="status"
			aria-live="polite"
		>
			<span class="dot" aria-hidden="true"></span>{syncLabel}
		</span>
	</div>

	{#if !sweeps.length}
		<div class="container">
			<p class="notice warn">No sweeps are scheduled yet. Ask the organizer to add some.</p>
		</div>
	{:else}
		<div class="container toolbar">
			<label class="name">
				<span>Your name</span>
				<input
					bind:value={counter}
					maxlength="80"
					placeholder="So the organizer can follow up"
					autocomplete="name"
				/>
			</label>
			<div class="row filters">
				{#if routes.length}
					<label class="field-inline">
						<select bind:value={route} aria-label="Route">
							<option value="">All routes</option>
							{#each routes as r (r)}<option value={r}>Route {r}</option>{/each}
						</select>
					</label>
				{/if}
				<label class="check small"
					><input type="checkbox" bind:checked={hideCounted} /> Hide counted</label
				>
				<span class="spacer"></span>
				<div class="seg" role="group" aria-label="View">
					<button class="btn small" class:active={view === 'list'} onclick={() => (view = 'list')}
						>List</button
					>
					<button class="btn small" class:active={view === 'map'} onclick={() => (view = 'map')}
						>Map</button
					>
				</div>
			</div>
			<div class="progress-line">
				<div class="bar">
					<span style:width={`${progress.total ? (progress.done / progress.total) * 100 : 0}%`}
					></span>
				</div>
				<span class="small tabular">{progress.done} of {progress.total} counted</span>
			</div>
			{#if sweep?.locked}<p class="notice warn">
					This sweep is locked. Counts can no longer be changed.
				</p>{/if}
			{#if sweep && Date.parse(sweep.startsAt) > Date.now() + 60 * 60_000}
				<p class="notice">
					This sweep starts {formatDate(sweep.startsAt, tz)} at {formatTime(sweep.startsAt, tz)}.
				</p>
			{/if}
			{#if problem}<p class="notice danger" role="alert">
					{problem} <button class="linkish" onclick={() => (problem = null)}>Dismiss</button>
				</p>{/if}
		</div>

		<div class="map-wrap" class:hidden={view !== 'map'}>
			<MapView
				{bounds}
				geolocate
				onready={ready}
				imperial={tz.startsWith('America/')}
				label="Count map"
			/>
			{#if focused}
				<div class="sheet card">
					<div class="row">
						<strong>{focused.label}</strong>
						<span class="spacer"></span>
						<button class="btn ghost small" aria-label="Close" onclick={() => (focusId = null)}
							>✕</button
						>
					</div>
					<p class="small muted">
						{focused.spaces} spaces · {durationLabel(focused.timeLimitMinutes)}
					</p>
					{@render controls(focused)}
				</div>
			{:else}
				<p class="map-hint">Yellow dashes still need counting. Tap one to count it.</p>
			{/if}
		</div>

		{#if view === 'list'}
			<ol class="container rows">
				{#each visible as f (f.id)}
					<li class="row-card" class:done={valueOf(f) != null} id={`f-${f.id}`}>
						<div class="info">
							<strong>{f.label}</strong>
							<span class="small muted">
								{f.kind === 'lot' ? 'Lot · ' : ''}{f.spaces} spaces · {durationLabel(
									f.timeLimitMinutes
								)}{f.route ? ` · Route ${f.route}` : ''}
							</span>
						</div>
						{@render controls(f)}
					</li>
				{:else}
					<li class="muted empty">Everything on this route is counted. Nice work.</li>
				{/each}
			</ol>
		{/if}
	{/if}
</div>

<style>
	.count-page {
		padding-bottom: 40px;
	}
	.topbar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 10px 16px;
		background: var(--surface);
		border-bottom: 1px solid var(--line-2);
	}
	.sweep-pick {
		flex: 1;
		min-width: 0;
	}
	.sweep-pick select {
		font-weight: 700;
	}
	.sync {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ok);
		white-space: nowrap;
	}
	.sync .dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: currentColor;
	}
	.sync.pending {
		color: var(--warn);
	}
	.sync.offline {
		color: var(--muted);
	}
	.toolbar {
		padding-top: 12px;
		display: grid;
		gap: 10px;
	}
	.name {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 10px;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.filters select {
		min-height: 34px;
		padding: 4px 8px;
	}
	.seg {
		display: flex;
	}
	.seg .btn:first-child {
		border-radius: 6px 0 0 6px;
	}
	.seg .btn:last-child {
		border-radius: 0 6px 6px 0;
		margin-left: -1px;
	}
	.progress-line {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.bar {
		flex: 1;
		height: 8px;
		background: var(--line-2);
		border-radius: 4px;
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--primary);
		transition: width 0.2s;
	}
	.rows {
		list-style: none;
		margin-top: 12px;
		display: grid;
		gap: 10px;
	}
	.row-card {
		background: var(--surface);
		border: 1px solid var(--line-2);
		border-left: 5px solid var(--line);
		border-radius: var(--radius);
		padding: 12px 14px;
		display: grid;
		gap: 8px;
	}
	.row-card.done {
		border-left-color: var(--primary);
	}
	.info {
		display: grid;
	}
	.controls {
		display: grid;
		grid-template-columns: 64px 1fr 64px;
		gap: 10px;
		align-items: center;
	}
	.big {
		height: 56px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--soft);
		font-size: 1.6rem;
		font-weight: 700;
		color: var(--ink);
		cursor: pointer;
		touch-action: manipulation;
	}
	.big.plus {
		background: var(--ink);
		color: #fff;
		border-color: var(--ink);
	}
	.big.alt {
		font-size: 0.9rem;
	}
	.big:disabled {
		opacity: 0.4;
	}
	.big:active:not(:disabled) {
		transform: scale(0.97);
	}
	.value {
		height: 56px;
		border: 0;
		background: none;
		font-size: 1.9rem;
		font-weight: 800;
		text-align: center;
		color: var(--ink);
		cursor: text;
	}
	.value small {
		display: block;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted);
		margin-top: -4px;
	}
	.value.muted {
		display: grid;
		place-items: center;
		color: var(--muted);
	}
	.value-input {
		height: 56px;
		font-size: 1.6rem !important;
		text-align: center;
		font-weight: 800;
	}
	.cell-meta {
		margin-top: -4px;
	}
	.linkish {
		background: none;
		border: 0;
		padding: 0;
		color: var(--primary);
		text-decoration: underline;
		font: inherit;
		cursor: pointer;
	}
	.map-wrap {
		position: relative;
		height: calc(100vh - 230px);
		min-height: 380px;
		margin-top: 12px;
	}
	.map-wrap.hidden {
		position: absolute;
		left: -10000px;
		width: 600px;
	}
	.sheet {
		position: absolute;
		left: 10px;
		right: 10px;
		bottom: 34px;
		max-width: 520px;
		margin: 0 auto;
	}
	.map-hint {
		position: absolute;
		bottom: 34px;
		left: 50%;
		transform: translateX(-50%);
		background: var(--ink);
		color: #fff;
		padding: 6px 12px;
		border-radius: 999px;
		font-size: 0.85rem;
		margin: 0;
	}
	.empty {
		text-align: center;
		padding: 24px;
	}
</style>
