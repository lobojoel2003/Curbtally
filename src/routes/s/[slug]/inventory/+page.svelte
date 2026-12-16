<script lang="ts">
	import { invalidate } from '$app/navigation';
	import type { Map as MlMap } from 'maplibre-gl';
	import { onDestroy, untrack } from 'svelte';
	import { api } from '$lib/api';
	import MapView from '$lib/components/MapView.svelte';
	import { findPlace } from '$lib/geocode';
	import {
		bboxOf,
		estimateCurbSpaces,
		estimateLotSpaces,
		lineLengthM,
		polygonAreaM2
	} from '$lib/geo';
	import {
		installFacilityLayers,
		onFacilityClick,
		setFacilities,
		setStudyArea
	} from '$lib/map/facilities';
	import { Sketch } from '$lib/map/sketch';
	import { durationLabel } from '$lib/time';
	import type { Facility, FacilityKind, LineString, Polygon, Side } from '$lib/types';

	let { data } = $props();
	const study = $derived(data.bundle.study);
	const facilities = $derived(data.bundle.facilities);
	const slug = $derived(study.slug);

	type Mode = 'idle' | 'area' | 'draw' | 'form';
	let map = $state<MlMap | null>(null);
	let mode = $state<Mode>('idle');
	let sketch = $state.raw<Sketch | null>(null);
	let pointCount = $state(0);
	let selectedId = $state<string | null>(null);
	let busy = $state(false);
	let message = $state<{ kind: 'ok' | 'danger'; text: string } | null>(null);
	let search = $state('');
	let searchResults = $state<{ name: string; bbox: [number, number, number, number] }[]>([]);

	interface Draft {
		id: string | null;
		kind: FacilityKind;
		geom: LineString | Polygon | null;
		street: string;
		side: Side;
		crossFrom: string;
		crossTo: string;
		label: string;
		labelEdited: boolean;
		spaces: number;
		spacesEdited: boolean;
		accessibleSpaces: number;
		timeLimitMinutes: number | null;
		pricing: Facility['pricing'];
		access: Facility['access'];
		owner: string;
		route: string;
		notes: string;
	}
	let draft = $state<Draft | null>(null);

	const SIDES: Record<Side, string> = {
		'': 'Not set',
		N: 'North',
		S: 'South',
		E: 'East',
		W: 'West'
	};
	const LIMITS = [null, 15, 30, 60, 90, 120, 180, 240, 480];
	const totals = $derived({
		curbs: facilities.filter((f) => f.kind === 'curb').length,
		lots: facilities.filter((f) => f.kind === 'lot').length,
		spaces: facilities.reduce((s, f) => s + f.spaces, 0)
	});
	const initialBounds = untrack(() =>
		bboxOf([data.bundle.study.area, ...data.bundle.facilities.map((f) => f.geom)])
	);
	const imperial = untrack(() => data.bundle.study.timezone.startsWith('America/'));

	const measure = $derived.by(() => {
		const g = draft?.geom;
		if (!g) return null;
		if (g.type === 'LineString') {
			const m = lineLengthM(g.coordinates);
			return {
				text: `${Math.round(m)} m (${Math.round(m * 3.28084)} ft) of curb`,
				estimate: estimateCurbSpaces(m, study.stallLengthM)
			};
		}
		const a = polygonAreaM2(g);
		return {
			text: `${Math.round(a).toLocaleString('en-US')} m² footprint`,
			estimate: estimateLotSpaces(a)
		};
	});

	function autoLabel(d: Draft) {
		if (d.kind === 'lot')
			return d.owner ? `${d.owner} lot` : d.street ? `Lot on ${d.street}` : 'Parking lot';
		if (!d.street) return 'Block face';
		let s = d.street;
		if (d.side) s += `, ${SIDES[d.side].toLowerCase()} side`;
		if (d.crossFrom && d.crossTo) s += `, ${d.crossFrom} to ${d.crossTo}`;
		return s;
	}

	// Auto values are derived and never written back, so what someone types
	// always wins over the suggestion.
	const shownLabel = $derived(draft ? (draft.labelEdited ? draft.label : autoLabel(draft)) : '');
	const shownSpaces = $derived(
		draft ? (draft.spacesEdited || !measure ? draft.spaces : measure.estimate) : 0
	);

	// Keep the map in step with the data and the selection.
	$effect(() => {
		if (!map) return;
		const hidden = new Set<string>();
		if (mode === 'form' && draft?.id) hidden.add(draft.id);
		setFacilities(
			map,
			facilities,
			(f) => ({
				color: f.kind === 'lot' ? '#2370cd' : '#1b64be',
				counted: true,
				selected: f.id === selectedId
			}),
			hidden
		);
		setStudyArea(map, mode === 'area' ? null : study.area);
	});

	function ready(m: MlMap) {
		installFacilityLayers(m);
		onFacilityClick(m, (id) => {
			if (mode === 'idle' || (mode === 'form' && draft?.id !== id)) select(id);
		});
		map = m;
		if (!initialBounds && study.place) {
			findPlace(study.place)
				.then((r) => r[0] && m.fitBounds(r[0].bbox, { padding: 20, maxZoom: 16, animate: false }))
				.catch(() => {});
		}
	}

	function clearSketch() {
		sketch?.destroy();
		sketch = null;
		pointCount = 0;
	}

	onDestroy(clearSketch);

	function flash(kind: 'ok' | 'danger', text: string) {
		message = { kind, text };
		if (kind === 'ok') setTimeout(() => message?.text === text && (message = null), 3500);
	}

	function startArea() {
		if (!map) return;
		clearSketch();
		draft = null;
		selectedId = null;
		mode = 'area';
		const ring = study.area?.coordinates[0];
		sketch = new Sketch(map, {
			kind: 'polygon',
			initial: ring ? ring.slice(0, -1) : undefined,
			onChange: () => (pointCount = sketch?.pointCount ?? 0),
			onFinish: () => (pointCount = sketch?.pointCount ?? 0),
			onCancel: cancel
		});
		pointCount = sketch.pointCount;
	}

	async function saveArea() {
		const geom = sketch?.geometry();
		if (!geom || geom.type !== 'Polygon') return;
		busy = true;
		try {
			await api(`/api/s/${slug}/area`, { method: 'PUT', body: { area: geom } });
			await invalidate('study:bundle');
			flash('ok', 'Study area saved.');
			cancel();
		} catch (e) {
			flash('danger', (e as Error).message);
		} finally {
			busy = false;
		}
	}

	async function clearArea() {
		busy = true;
		try {
			await api(`/api/s/${slug}/area`, { method: 'PUT', body: { area: null } });
			await invalidate('study:bundle');
			cancel();
		} finally {
			busy = false;
		}
	}

	function newDraft(kind: FacilityKind): Draft {
		const last = facilities[facilities.length - 1];
		return {
			id: null,
			kind,
			geom: null,
			street: '',
			side: '',
			crossFrom: '',
			crossTo: '',
			label: '',
			labelEdited: false,
			spaces: 0,
			spacesEdited: false,
			accessibleSpaces: 0,
			timeLimitMinutes: kind === 'curb' ? (last?.timeLimitMinutes ?? 120) : null,
			pricing: 'free',
			access: 'public',
			owner: '',
			route: last?.route ?? '',
			notes: ''
		};
	}

	function startDraw(kind: FacilityKind) {
		if (!map) return;
		clearSketch();
		selectedId = null;
		draft = newDraft(kind);
		mode = 'draw';
		sketch = new Sketch(map, {
			kind: kind === 'curb' ? 'line' : 'polygon',
			onChange: (g) => {
				pointCount = sketch?.pointCount ?? 0;
				if (draft) draft.geom = g;
			},
			onFinish: (g) => {
				if (draft) draft.geom = g;
				mode = 'form';
			},
			onCancel: cancel
		});
	}

	function select(id: string) {
		const f = facilities.find((x) => x.id === id);
		if (!f) return;
		clearSketch();
		selectedId = id;
		draft = {
			id: f.id,
			kind: f.kind,
			geom: f.geom,
			street: f.street,
			side: f.side,
			crossFrom: f.crossFrom,
			crossTo: f.crossTo,
			label: f.label,
			labelEdited: f.label !== autoLabel({ ...(f as unknown as Draft), labelEdited: false }),
			spaces: f.spaces,
			spacesEdited: true,
			accessibleSpaces: f.accessibleSpaces,
			timeLimitMinutes: f.timeLimitMinutes,
			pricing: f.pricing,
			access: f.access,
			owner: f.owner,
			route: f.route,
			notes: f.notes
		};
		mode = 'form';
		if (map) {
			const ring =
				f.geom.type === 'LineString' ? f.geom.coordinates : f.geom.coordinates[0].slice(0, -1);
			sketch = new Sketch(map, {
				kind: f.kind === 'curb' ? 'line' : 'polygon',
				initial: ring,
				onChange: (g) => draft && g && (draft.geom = g),
				onCancel: cancel
			});
			const b = bboxOf([f.geom]);
			if (b) map.fitBounds(b, { padding: 120, maxZoom: 18, duration: 400 });
		}
	}

	function cancel() {
		clearSketch();
		draft = null;
		selectedId = null;
		mode = 'idle';
	}

	async function saveDraft(e: SubmitEvent) {
		e.preventDefault();
		if (!draft?.geom) return;
		busy = true;
		const body = {
			label: shownLabel.trim() || autoLabel(draft),
			street: draft.street,
			side: draft.side,
			crossFrom: draft.crossFrom,
			crossTo: draft.crossTo,
			geom: draft.geom,
			spaces: Number(shownSpaces),
			accessibleSpaces: Number(draft.accessibleSpaces),
			timeLimitMinutes: draft.timeLimitMinutes,
			pricing: draft.pricing,
			access: draft.access,
			owner: draft.owner,
			route: draft.route,
			notes: draft.notes
		};
		try {
			if (draft.id) await api(`/api/s/${slug}/facilities/${draft.id}`, { method: 'PATCH', body });
			else await api(`/api/s/${slug}/facilities`, { body: { ...body, kind: draft.kind } });
			await invalidate('study:bundle');
			flash('ok', draft.id ? 'Saved.' : `Added ${body.label}.`);
			const again = !draft.id ? draft.kind : null;
			cancel();
			if (again) startDraw(again);
		} catch (err) {
			flash('danger', (err as Error).message);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		if (!draft?.id || !confirm(`Delete “${draft.label}” and all of its counts?`)) return;
		busy = true;
		try {
			await api(`/api/s/${slug}/facilities/${draft.id}`, { method: 'DELETE' });
			await invalidate('study:bundle');
			cancel();
			flash('ok', 'Deleted.');
		} catch (err) {
			flash('danger', (err as Error).message);
		} finally {
			busy = false;
		}
	}

	async function move(id: string, dir: -1 | 1) {
		const ids = facilities.map((f) => f.id);
		const i = ids.indexOf(id);
		const j = i + dir;
		if (j < 0 || j >= ids.length) return;
		[ids[i], ids[j]] = [ids[j], ids[i]];
		await api(`/api/s/${slug}/facilities/order`, { method: 'PUT', body: { ids } });
		await invalidate('study:bundle');
	}

	async function importFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		busy = true;
		try {
			const res = await api<{ imported: number; skipped: { reason: string }[] }>(
				`/api/s/${slug}/facilities/import`,
				{ raw: await file.text() }
			);
			await invalidate('study:bundle');
			flash(
				'ok',
				`Imported ${res.imported} features${res.skipped.length ? `, skipped ${res.skipped.length}` : ''}.`
			);
			const b = bboxOf(data.bundle.facilities.map((f) => f.geom));
			if (b && map) map.fitBounds(b, { padding: 48, maxZoom: 18 });
		} catch (err) {
			flash('danger', (err as Error).message);
		} finally {
			busy = false;
			input.value = '';
		}
	}

	async function runSearch(e: SubmitEvent) {
		e.preventDefault();
		if (!search.trim()) return;
		try {
			searchResults = await findPlace(search);
			if (searchResults[0] && map)
				map.fitBounds(searchResults[0].bbox, { padding: 20, maxZoom: 17 });
			if (!searchResults.length) flash('danger', 'No places found.');
		} catch (err) {
			flash('danger', (err as Error).message);
		}
	}
</script>

<div class="editor">
	<div class="map-pane">
		<MapView bounds={initialBounds} {imperial} onready={ready} label="Inventory map" />
		{#if mode === 'draw' || mode === 'area'}
			<div class="draw-hint" role="status">
				{#if mode === 'area'}
					Click to outline the study area, then click the first point to close it. Drag points to
					adjust.
				{:else if draft?.kind === 'curb'}
					Click along the curb from one corner to the next. Click the last point again or press
					Enter to finish.
				{:else}
					Click around the lot's edge, then click the first point to close it.
				{/if}
			</div>
		{/if}
	</div>

	<aside class="panel">
		{#if message}<p class="notice {message.kind}" role="status">{message.text}</p>{/if}

		{#if mode === 'idle'}
			<form class="search row" onsubmit={runSearch}>
				<label class="visually-hidden" for="place-search">Find a place</label>
				<input
					id="place-search"
					type="search"
					bind:value={search}
					placeholder="Find a town or street"
				/>
				<button class="btn" type="submit">Go</button>
			</form>

			<div class="tools">
				<button class="btn primary" onclick={() => startDraw('curb')} disabled={!map}
					>Add block face</button
				>
				<button class="btn primary" onclick={() => startDraw('lot')} disabled={!map}>Add lot</button
				>
				<button class="btn" onclick={startArea} disabled={!map}
					>{study.area ? 'Edit study area' : 'Draw study area'}</button
				>
				<label class="btn">
					Import GeoJSON
					<input
						class="visually-hidden"
						type="file"
						accept=".geojson,.json,application/geo+json,application/json"
						onchange={importFile}
					/>
				</label>
			</div>

			<div class="summary tabular">
				<div><strong>{totals.spaces.toLocaleString('en-US')}</strong><span>spaces</span></div>
				<div><strong>{totals.curbs}</strong><span>block faces</span></div>
				<div><strong>{totals.lots}</strong><span>lots</span></div>
			</div>

			{#if !facilities.length}
				<div class="empty">
					<h2>Start the inventory</h2>
					<ol>
						<li>Find your downtown with the search box, or zoom the map.</li>
						<li>Draw the study area so the report shows its boundary.</li>
						<li>Add each block face along its curb, and each lot.</li>
					</ol>
					<p class="muted small">The list order is the walking order volunteers will see.</p>
				</div>
			{:else}
				<ol class="fac-list">
					{#each facilities as f, i (f.id)}
						<li class:selected={f.id === selectedId}>
							<button class="pick" onclick={() => select(f.id)}>
								<span class="kind" class:lot={f.kind === 'lot'} aria-hidden="true"></span>
								<span class="lbl">{f.label}</span>
								<span class="meta tabular"
									>{f.spaces} · {durationLabel(f.timeLimitMinutes)}{f.route
										? ` · ${f.route}`
										: ''}</span
								>
							</button>
							<span class="order">
								<button
									class="btn ghost small"
									aria-label={`Move ${f.label} up`}
									disabled={i === 0}
									onclick={() => move(f.id, -1)}>↑</button
								>
								<button
									class="btn ghost small"
									aria-label={`Move ${f.label} down`}
									disabled={i === facilities.length - 1}
									onclick={() => move(f.id, 1)}>↓</button
								>
							</span>
						</li>
					{/each}
				</ol>
			{/if}
		{:else if mode === 'area'}
			<h2>Study area</h2>
			<p class="muted small">
				{pointCount} points. Drag a point to move it, drag a midpoint to add one, right-click a point
				to remove it.
			</p>
			<div class="row">
				<button class="btn primary" onclick={saveArea} disabled={busy || pointCount < 3}
					>Save area</button
				>
				<button
					class="btn"
					onclick={() => sketch?.undo()}
					disabled={!sketch?.drawing || pointCount === 0}>Undo point</button
				>
				<button class="btn ghost" onclick={cancel}>Cancel</button>
				{#if study.area}<button class="btn danger" onclick={clearArea} disabled={busy}
						>Remove</button
					>{/if}
			</div>
		{:else if mode === 'draw'}
			<h2>{draft?.kind === 'curb' ? 'New block face' : 'New lot'}</h2>
			<p class="muted small">{pointCount} {pointCount === 1 ? 'point' : 'points'} so far.</p>
			<div class="row">
				<button
					class="btn primary"
					onclick={() => sketch?.finish()}
					disabled={pointCount < (draft?.kind === 'curb' ? 2 : 3)}>Finish shape</button
				>
				<button class="btn" onclick={() => sketch?.undo()} disabled={pointCount === 0}
					>Undo point</button
				>
				<button class="btn ghost" onclick={cancel}>Cancel</button>
			</div>
		{:else if mode === 'form' && draft}
			<form class="stack" onsubmit={saveDraft}>
				<div class="row">
					<h2>{draft.id ? 'Edit' : 'New'} {draft.kind === 'curb' ? 'block face' : 'lot'}</h2>
				</div>
				{#if measure}<p class="measure small">
						{measure.text}. Drag the shape's points on the map to adjust it.
					</p>{/if}
				<div class="form-grid">
					<label class="field full">
						<span>Street</span>
						<input bind:value={draft.street} maxlength="120" placeholder="Main Street" />
					</label>
					{#if draft.kind === 'curb'}
						<label class="field">
							<span>Side of street</span>
							<select bind:value={draft.side}>
								{#each Object.entries(SIDES) as [v, name] (v)}<option value={v}>{name}</option
									>{/each}
							</select>
						</label>
						<label class="field">
							<span>Route</span>
							<input bind:value={draft.route} maxlength="60" placeholder="A" />
						</label>
						<label class="field">
							<span>From cross street</span>
							<input bind:value={draft.crossFrom} maxlength="120" placeholder="1st Ave" />
						</label>
						<label class="field">
							<span>To cross street</span>
							<input bind:value={draft.crossTo} maxlength="120" placeholder="2nd Ave" />
						</label>
					{:else}
						<label class="field">
							<span>Who may park</span>
							<select bind:value={draft.access}>
								<option value="public">Anyone (public)</option>
								<option value="customer">Customers only</option>
								<option value="private">Private (permit, staff)</option>
							</select>
						</label>
						<label class="field">
							<span>Route</span>
							<input bind:value={draft.route} maxlength="60" placeholder="A" />
						</label>
						<label class="field full">
							<span>Owner</span>
							<input bind:value={draft.owner} maxlength="160" placeholder="City of Maple Falls" />
						</label>
					{/if}
					<label class="field full">
						<span>Label</span>
						<input
							value={shownLabel}
							oninput={(e) => {
								if (!draft) return;
								draft.label = e.currentTarget.value;
								draft.labelEdited = true;
							}}
							maxlength="160"
							required
						/>
					</label>
					<label class="field">
						<span>Legal spaces</span>
						<input
							type="number"
							min="0"
							max="5000"
							value={shownSpaces}
							oninput={(e) => {
								if (!draft) return;
								draft.spaces = Number(e.currentTarget.value);
								draft.spacesEdited = true;
							}}
							required
						/>
						{#if measure}
							<span class="hint">
								Estimate: {measure.estimate}
								{#if shownSpaces !== measure.estimate}
									<button
										type="button"
										class="link"
										onclick={() =>
											draft &&
											measure &&
											((draft.spaces = measure.estimate), (draft.spacesEdited = false))}>use</button
									>
								{/if}
							</span>
						{/if}
					</label>
					<label class="field">
						<span>Accessible</span>
						<input type="number" min="0" max={shownSpaces} bind:value={draft.accessibleSpaces} />
					</label>
					<label class="field">
						<span>Time limit</span>
						<select bind:value={draft.timeLimitMinutes}>
							{#each LIMITS as l (l)}<option value={l}>{durationLabel(l)}</option>{/each}
							{#if draft.timeLimitMinutes != null && !LIMITS.includes(draft.timeLimitMinutes)}
								<option value={draft.timeLimitMinutes}
									>{durationLabel(draft.timeLimitMinutes)}</option
								>
							{/if}
						</select>
					</label>
					<label class="field">
						<span>Pricing</span>
						<select bind:value={draft.pricing}>
							<option value="free">Free</option>
							<option value="paid">Paid</option>
							<option value="permit">Permit</option>
						</select>
					</label>
					<label class="field full">
						<span>Notes</span>
						<textarea
							bind:value={draft.notes}
							maxlength="2000"
							placeholder="Loading zone 7–10 AM; hydrant mid-block"
						></textarea>
					</label>
				</div>
				<div class="row">
					<button class="btn primary" type="submit" disabled={busy || !draft.geom}
						>{draft.id ? 'Save changes' : 'Save and add another'}</button
					>
					<button class="btn ghost" type="button" onclick={cancel}
						>{draft.id ? 'Close' : 'Cancel'}</button
					>
					<span class="spacer"></span>
					{#if draft.id}<button class="btn danger" type="button" onclick={remove} disabled={busy}
							>Delete</button
						>{/if}
				</div>
			</form>
		{/if}
	</aside>
</div>

<style>
	.editor {
		display: grid;
		grid-template-columns: 1fr 420px;
		height: calc(100vh - var(--header-h) - 104px);
		min-height: 560px;
	}
	.map-pane {
		position: relative;
		min-height: 0;
	}
	.draw-hint {
		position: absolute;
		left: 50%;
		top: 14px;
		transform: translateX(-50%);
		background: var(--ink);
		color: #fff;
		padding: 8px 14px;
		border-radius: 999px;
		font-size: 0.85rem;
		box-shadow: var(--shadow);
		max-width: calc(100% - 120px);
		text-align: center;
	}
	.panel {
		overflow-y: auto;
		padding: 18px;
		background: var(--surface);
		border-left: 1px solid var(--line-2);
	}
	.panel > * + * {
		margin-top: 14px;
	}
	.panel h2 {
		font-size: 1.1rem;
		margin: 0;
	}
	.search {
		flex-wrap: nowrap;
	}
	.tools {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}
	.summary {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		background: var(--soft);
		border-radius: var(--radius-sm);
		padding: 10px;
		text-align: center;
	}
	.summary strong {
		display: block;
		font-size: 1.25rem;
	}
	.summary span {
		font-size: 0.78rem;
		color: var(--muted);
	}
	.empty ol {
		padding-left: 18px;
		color: var(--ink-2);
	}
	.fac-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line-2);
	}
	.fac-list li {
		display: flex;
		align-items: center;
		border-bottom: 1px solid var(--line-2);
	}
	.fac-list li.selected {
		background: var(--accent-soft);
	}
	.pick {
		flex: 1;
		display: grid;
		grid-template-columns: 14px 1fr;
		column-gap: 8px;
		text-align: left;
		background: none;
		border: 0;
		padding: 9px 4px;
		font: inherit;
		cursor: pointer;
		color: var(--ink);
	}
	.pick .lbl {
		font-weight: 600;
		font-size: 0.9rem;
	}
	.pick .meta {
		grid-column: 2;
		font-size: 0.78rem;
		color: var(--muted);
	}
	.kind {
		width: 14px;
		height: 4px;
		border-radius: 2px;
		background: #1b64be;
		margin-top: 9px;
	}
	.kind.lot {
		height: 12px;
		margin-top: 5px;
		background: #2370cd;
		opacity: 0.75;
	}
	.order {
		display: flex;
	}
	.measure {
		background: var(--primary-soft);
		padding: 8px 10px;
		border-radius: var(--radius-sm);
		margin: 0;
	}
	.link {
		background: none;
		border: 0;
		color: var(--primary);
		text-decoration: underline;
		cursor: pointer;
		font: inherit;
		padding: 0 2px;
	}
	@media (max-width: 900px) {
		.editor {
			grid-template-columns: 1fr;
			grid-template-rows: 55vh auto;
			height: auto;
		}
		.panel {
			border-left: 0;
			border-top: 1px solid var(--line-2);
		}
	}
</style>
