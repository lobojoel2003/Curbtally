<script lang="ts">
	import type { Map as MlMap, Popup } from 'maplibre-gl';
	import { onDestroy, untrack } from 'svelte';
	import {
		GROUP_LABELS,
		LIMIT_LABELS,
		analyze,
		comparePeriods,
		pct,
		rate,
		type GroupKey,
		type LimitKey
	} from '$lib/analysis';
	import MapView from '$lib/components/MapView.svelte';
	import OccupancyLegend from '$lib/components/OccupancyLegend.svelte';
	import TimeChart, { type ChartSeries } from '$lib/components/TimeChart.svelte';
	import { comparisonFindings, inventorySentence, periodFindings } from '$lib/findings';
	import { bboxOf } from '$lib/geo';
	import {
		installFacilityLayers,
		onFacilityClick,
		setFacilities,
		setStudyArea
	} from '$lib/map/facilities';
	import {
		CHANGE_CLASSES,
		NOT_COUNTED,
		SERIES_COLORS,
		changeColor,
		occupancyColor
	} from '$lib/scale';
	import { durationLabel, formatDate, formatDateShort, formatTime } from '$lib/time';
	import type { StudyBundle } from '$lib/types';

	let { data } = $props();
	const bundle = $derived<StudyBundle | null>(data.locked ? null : data.bundle);

	const analysis = $derived(bundle ? analyze(bundle) : null);
	let periodId = $state<string | null>(null);
	let compareId = $state<string>('');
	const summary = $derived(
		analysis?.periods.find((p) => p.period.id === periodId) ??
			analysis?.periods.find((p) => p.peak) ??
			analysis?.periods[0] ??
			null
	);
	const compareSummary = $derived(
		compareId ? (analysis?.periods.find((p) => p.period.id === compareId) ?? null) : null
	);
	const comparison = $derived(
		summary && compareSummary && bundle
			? comparePeriods(summary, compareSummary, bundle.facilities)
			: null
	);
	const tz = $derived(bundle?.study.timezone ?? 'UTC');
	const target = $derived(analysis?.target ?? 0.85);

	// Map state: which sweep is shown, or the before/after change.
	let sweepIndex = $state(0);
	let mapMode = $state<'sweep' | 'change'>('sweep');
	let playing = $state(false);
	const periodSweeps = $derived(summary?.sweeps.filter((s) => s.occupancy != null) ?? []);
	const shown = $derived(periodSweeps[sweepIndex] ?? null);

	$effect(() => {
		// Jump to the peak whenever the period changes.
		const s = summary;
		untrack(() => {
			const i = s?.peak ? periodSweeps.findIndex((x) => x.sweep.id === s.peak?.sweep.id) : 0;
			sweepIndex = Math.max(0, i);
			if (!compareSummary) mapMode = 'sweep';
		});
	});

	let timer: ReturnType<typeof setInterval> | undefined;
	function togglePlay() {
		playing = !playing;
		clearInterval(timer);
		if (playing)
			timer = setInterval(() => {
				sweepIndex = (sweepIndex + 1) % Math.max(1, periodSweeps.length);
			}, 1300);
	}
	onDestroy(() => clearInterval(timer));

	let map = $state<MlMap | null>(null);
	let popup: Popup | null = null;
	const bounds = untrack(() =>
		data.locked
			? null
			: bboxOf([data.bundle.study.area, ...data.bundle.facilities.map((f) => f.geom)])
	);

	$effect(() => {
		if (!map || !bundle || !analysis) return;
		const counts = shown ? analysis.counts.get(shown.sweep.id) : undefined;
		const deltas = comparison
			? new Map(comparison.facilities.map((c) => [c.facility.id, c.delta]))
			: null;
		setFacilities(map, bundle.facilities, (f) => {
			if (mapMode === 'change' && deltas) {
				const d = deltas.get(f.id);
				return { color: changeColor(d), counted: d != null };
			}
			const r = rate(counts?.get(f.id), f.spaces);
			return { color: r == null ? NOT_COUNTED.color : occupancyColor(r), counted: r != null };
		});
		setStudyArea(map, bundle.study.area);
	});

	async function ready(m: MlMap) {
		installFacilityLayers(m);
		const { Popup } = await import('maplibre-gl');
		onFacilityClick(m, (id, e) => {
			if (!bundle || !analysis || !summary) return;
			const f = bundle.facilities.find((x) => x.id === id);
			if (!f) return;
			const now = shown ? rate(analysis.counts.get(shown.sweep.id)?.get(f.id), f.spaces) : null;
			const occ = shown ? analysis.counts.get(shown.sweep.id)?.get(f.id) : undefined;
			const html = document.createElement('div');
			const title = document.createElement('strong');
			title.textContent = f.label;
			const lines = [
				`${f.spaces} spaces · ${durationLabel(f.timeLimitMinutes)}${f.kind === 'lot' && f.owner ? ` · ${f.owner}` : ''}`,
				shown ? `${formatTime(shown.sweep.startsAt, tz)}: ${occ ?? '–'} parked (${pct(now)})` : '',
				`At the peak: ${pct(summary.facilityAtPeak.get(f.id))} · highest ${pct(summary.facilityMax.get(f.id))}`
			].filter(Boolean);
			html.append(title);
			for (const l of lines) {
				const p = document.createElement('div');
				p.textContent = l;
				html.append(p);
			}
			popup?.remove();
			popup = new Popup({ closeButton: true, maxWidth: '280px' })
				.setLngLat(e.lngLat)
				.setDOMContent(html)
				.addTo(m);
		});
		map = m;
	}

	const series = $derived.by<ChartSeries[]>(() => {
		if (!summary) return [];
		if (comparison && compareSummary)
			return [summary, compareSummary].map((s, i) => ({
				key: s.period.id,
				label: s.period.name,
				color: SERIES_COLORS[i],
				points: s.hourly.map((h) => ({ minutes: h.minutes, value: h.occupancy }))
			}));
		if (summary.days.length <= SERIES_COLORS.length)
			return summary.days.map((d, i) => ({
				key: d.key,
				label: formatDateShort(`${d.date}T12:00:00Z`, 'UTC'),
				color: SERIES_COLORS[i],
				points: d.points.map((p) => ({ minutes: p.minutes, value: p.occupancy, id: p.sweepId }))
			}));
		return [
			{
				key: 'avg',
				label: 'Average',
				color: SERIES_COLORS[0],
				points: summary.hourly.map((h) => ({ minutes: h.minutes, value: h.occupancy }))
			}
		];
	});

	const findings = $derived(
		bundle && analysis && summary
			? [
					inventorySentence(analysis, bundle.facilities),
					...periodFindings(bundle.study, analysis, summary, bundle.facilities)
				]
			: []
	);
	const compareFindings = $derived(
		bundle && summary && compareSummary
			? comparisonFindings(summary, compareSummary, bundle.facilities, target)
			: []
	);

	const reportHref = $derived(
		bundle
			? `/s/${bundle.study.slug}/report.pdf?${new URLSearchParams({ ...(summary ? { period: summary.period.id } : {}), ...(compareId ? { compare: compareId } : {}) })}`
			: '#'
	);
</script>

{#if bundle && analysis}
	{@const study = bundle.study}
	{@const peak = summary?.peak ?? null}
	<div class="dash">
		{#if study.isDemo}
			<p class="notice warn">
				This is a demonstration study. The inventory follows real streets, but every count is
				simulated.
			</p>
		{/if}

		<div class="controls row">
			{#if analysis.periods.length > 1}
				<label class="inline">
					<span>Period</span>
					<select
						value={summary?.period.id}
						onchange={(e) => (periodId = (e.currentTarget as HTMLSelectElement).value)}
					>
						{#each analysis.periods as p (p.period.id)}<option value={p.period.id}
								>{p.period.name}</option
							>{/each}
					</select>
				</label>
				<label class="inline">
					<span>Compare with</span>
					<select bind:value={compareId}>
						<option value="">Nothing</option>
						{#each analysis.periods.filter((p) => p.period.id !== summary?.period.id) as p (p.period.id)}
							<option value={p.period.id}>{p.period.name}</option>
						{/each}
					</select>
				</label>
			{/if}
			<span class="spacer"></span>
			<a class="btn primary" href={reportHref} target="_blank" rel="noopener">PDF report</a>
			<a class="btn" href={`/s/${study.slug}/data/counts.csv`}>Counts CSV</a>
			<a class="btn" href={`/s/${study.slug}/data/inventory.geojson`}>GeoJSON</a>
		</div>

		{#if !bundle.facilities.length}
			<div class="card empty">
				<h2>No inventory yet</h2>
				<p>Results appear once block faces are drawn and counted.</p>
				{#if bundle.role === 'organizer'}<a class="btn primary" href={`/s/${study.slug}/inventory`}
						>Start the inventory</a
					>{/if}
			</div>
		{:else}
			<div class="tiles">
				<div class="tile">
					<span class="v tabular">{analysis.supply.toLocaleString('en-US')}</span>
					<span class="l">spaces inventoried</span>
					<span class="n">{analysis.facilities} block faces and lots</span>
				</div>
				<div class="tile">
					<span class="v tabular">{pct(peak?.occupancy)}</span>
					<span class="l">occupancy at the peak</span>
					<span class="n"
						>{peak
							? `${formatTime(peak.sweep.startsAt, tz)}, ${formatDateShort(peak.sweep.startsAt, tz)}`
							: 'No counts yet'}</span
					>
				</div>
				<div class="tile">
					<span class="v tabular">{peak ? peak.available.toLocaleString('en-US') : '–'}</span>
					<span class="l">empty spaces at the peak</span>
					<span class="n">{peak ? `${pct(peak.coverage)} of spaces counted` : ''}</span>
				</div>
				<div class="tile">
					<span class="v tabular">{peak ? `${peak.atTarget} / ${peak.counted}` : '–'}</span>
					<span class="l">faces and lots at or over {pct(target)}</span>
					<span class="n"
						>{summary
							? `${summary.sweepsOverTarget} of ${summary.complete.length || summary.sweeps.length} sweeps over target overall`
							: ''}</span
					>
				</div>
			</div>

			<div class="main-grid">
				<section class="card map-card">
					<div class="row map-head">
						{#if mapMode === 'change' && comparison}
							<h2>Change at the peak: {compareSummary?.period.name} vs {summary?.period.name}</h2>
						{:else if shown}
							<h2>
								{formatDateShort(shown.sweep.startsAt, tz)} · {formatTime(shown.sweep.startsAt, tz)}
								<span class="occ">{pct(shown.occupancy)} full</span>
								{#if shown.sweep.id === peak?.sweep.id}<span class="badge">Peak</span>{/if}
							</h2>
						{:else}
							<h2>Study area</h2>
						{/if}
						<span class="spacer"></span>
						{#if comparison}
							<div class="seg">
								<button
									class="btn small"
									class:active={mapMode === 'sweep'}
									onclick={() => (mapMode = 'sweep')}>By sweep</button
								>
								<button
									class="btn small"
									class:active={mapMode === 'change'}
									onclick={() => (mapMode = 'change')}>Change</button
								>
							</div>
						{/if}
					</div>
					<div class="map-box">
						<MapView
							{bounds}
							onready={ready}
							imperial={tz.startsWith('America/')}
							label="Occupancy map"
						/>
					</div>
					{#if mapMode === 'sweep' && periodSweeps.length > 1}
						<div class="slider row">
							<button
								class="btn small"
								onclick={togglePlay}
								aria-label={playing ? 'Pause' : 'Play through the day'}
								>{playing ? '❚❚' : '▶'}</button
							>
							<input
								type="range"
								min="0"
								max={periodSweeps.length - 1}
								step="1"
								bind:value={sweepIndex}
								aria-label="Sweep"
								aria-valuetext={shown
									? `${formatDate(shown.sweep.startsAt, tz)} ${formatTime(shown.sweep.startsAt, tz)}`
									: ''}
							/>
							<span class="small tabular when"
								>{shown ? formatTime(shown.sweep.startsAt, tz) : ''}</span
							>
						</div>
					{/if}
					{#if mapMode === 'change'}
						<div class="change-legend">
							{#each CHANGE_CLASSES as c (c.label)}<span
									><i style:background={c.color}></i>{c.label}</span
								>{/each}
						</div>
					{:else}
						<OccupancyLegend />
					{/if}
				</section>

				<section class="card findings">
					<h2>Findings</h2>
					{#if summary}
						<ul>
							{#each findings as f, i (i)}<li>{f}</li>{/each}
						</ul>
						{#if compareFindings.length}
							<h3>Before and after</h3>
							<ul>
								{#each compareFindings as f, i (i)}<li>{f}</li>{/each}
							</ul>
						{/if}
					{/if}
					<p class="small muted">
						Peak and averages use sweeps that counted at least {pct(analysis.minCoverage)} of spaces.
						<a href="/method">How this is measured</a>
					</p>
				</section>
			</div>

			{#if series.some((s) => s.points.length)}
				<section class="card">
					<TimeChart
						title={comparison ? 'Average occupancy by time of day' : 'Occupancy through the day'}
						{series}
						{target}
						selectedId={shown?.sweep.id}
						onpick={(id) => {
							const i = periodSweeps.findIndex((s) => s.sweep.id === id);
							if (i >= 0) {
								sweepIndex = i;
								mapMode = 'sweep';
							}
						}}
					/>
				</section>
			{/if}

			{#if peak}
				<div class="grid-2 breakdowns">
					<section class="card">
						<h2>At the peak, by type</h2>
						<table class="data">
							<thead
								><tr
									><th>Type</th><th class="num">Spaces</th><th class="num">Parked</th><th
										class="num">Occupancy</th
									></tr
								></thead
							>
							<tbody>
								{#each Object.keys(GROUP_LABELS) as k (k)}
									{@const t = peak.groups[k as GroupKey]}
									{#if t}
										<tr>
											<td>{GROUP_LABELS[k as GroupKey]}</td>
											<td class="num">{t.supply.toLocaleString('en-US')}</td>
											<td class="num">{t.occupied.toLocaleString('en-US')}</td>
											<td class="num"
												><span class="swatch" style:background={occupancyColor(t.occupancy)}
												></span>{pct(t.occupancy)}</td
											>
										</tr>
									{/if}
								{/each}
							</tbody>
						</table>
					</section>
					<section class="card">
						<h2>At the peak, by time limit</h2>
						<table class="data">
							<thead
								><tr
									><th>Regulation</th><th class="num">Spaces</th><th class="num">Parked</th><th
										class="num">Occupancy</th
									></tr
								></thead
							>
							<tbody>
								{#each Object.keys(LIMIT_LABELS) as k (k)}
									{@const t = peak.limits[k as LimitKey]}
									{#if t}
										<tr>
											<td>{LIMIT_LABELS[k as LimitKey]}</td>
											<td class="num">{t.supply.toLocaleString('en-US')}</td>
											<td class="num">{t.occupied.toLocaleString('en-US')}</td>
											<td class="num"
												><span class="swatch" style:background={occupancyColor(t.occupancy)}
												></span>{pct(t.occupancy)}</td
											>
										</tr>
									{/if}
								{/each}
							</tbody>
						</table>
					</section>
				</div>
			{/if}

			{#if summary && summary.sweeps.length}
				<section class="card heat">
					<h2>Every block face, every sweep</h2>
					<p class="small muted">
						Share of spaces occupied. Click a column to show that sweep on the map.
					</p>
					<div class="heat-scroll">
						<table class="data heat-table">
							<thead>
								<tr>
									<th class="sticky">Block face or lot</th>
									<th class="num">Spaces</th>
									{#each summary.sweeps as s (s.sweep.id)}
										{@const i = periodSweeps.findIndex((p) => p.sweep.id === s.sweep.id)}
										<th class="num col" class:current={shown?.sweep.id === s.sweep.id}>
											<button
												class="colbtn"
												disabled={i < 0}
												onclick={() => ((sweepIndex = i), (mapMode = 'sweep'))}
											>
												{formatDateShort(s.sweep.startsAt, tz).replace(/^\w+, /, '')}<br
												/>{formatTime(s.sweep.startsAt, tz)}
											</button>
										</th>
									{/each}
								</tr>
							</thead>
							<tbody>
								{#each bundle.facilities.filter((f) => f.spaces > 0) as f (f.id)}
									<tr>
										<td class="sticky label" title={f.label}>{f.label}</td>
										<td class="num">{f.spaces}</td>
										{#each summary.sweeps as s (s.sweep.id)}
											{@const r = rate(analysis.counts.get(s.sweep.id)?.get(f.id), f.spaces)}
											<td
												class="num cell"
												style:background={r == null ? 'transparent' : occupancyColor(r)}
												style:color={r == null ? 'var(--muted)' : r >= 0.7 ? '#fff' : '#0b1b2e'}
											>
												{r == null ? '·' : Math.round(r * 100)}
											</td>
										{/each}
									</tr>
								{/each}
								<tr class="total">
									<td class="sticky label">All counted</td>
									<td class="num">{analysis.supply}</td>
									{#each summary.sweeps as s (s.sweep.id)}<td class="num"
											>{s.occupancy == null ? '·' : Math.round(s.occupancy * 100)}</td
										>{/each}
								</tr>
							</tbody>
						</table>
					</div>
				</section>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.dash {
		display: grid;
		gap: 16px;
	}
	.controls .inline {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.controls select {
		width: auto;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 12px;
	}
	.tile {
		background: var(--surface);
		border: 1px solid var(--line-2);
		border-radius: var(--radius);
		padding: 14px 16px;
		display: grid;
	}
	.tile .v {
		font-size: 1.9rem;
		font-weight: 800;
		letter-spacing: -0.02em;
		line-height: 1.1;
	}
	.tile .l {
		font-size: 0.88rem;
		font-weight: 600;
	}
	.tile .n {
		font-size: 0.78rem;
		color: var(--muted);
	}
	.main-grid {
		display: grid;
		grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
		gap: 16px;
		align-items: start;
	}
	.map-card {
		display: grid;
		gap: 10px;
		padding: 16px;
		align-content: start;
	}
	.map-head h2 {
		font-size: 1.05rem;
		margin: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.occ {
		color: var(--primary);
	}
	.map-box {
		height: 460px;
		border-radius: 8px;
		overflow: hidden;
	}
	.slider input {
		flex: 1;
		accent-color: var(--primary);
	}
	.when {
		min-width: 70px;
		text-align: right;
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
	.change-legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		font-size: 0.8rem;
	}
	.change-legend i {
		display: inline-block;
		width: 18px;
		height: 5px;
		border-radius: 3px;
		margin-right: 6px;
		vertical-align: 2px;
	}
	.findings ul {
		padding-left: 18px;
		margin: 0 0 12px;
	}
	.findings li {
		margin-bottom: 8px;
	}
	.findings li::marker {
		color: var(--accent);
	}
	.findings h3 {
		margin-top: 12px;
	}
	.heat-scroll {
		overflow-x: auto;
	}
	.heat-table {
		font-size: 0.8rem;
	}
	.heat-table td.cell {
		text-align: center;
		font-weight: 600;
		border: 2px solid #fff;
		min-width: 46px;
	}
	.heat-table .sticky {
		position: sticky;
		left: 0;
		background: var(--surface);
		z-index: 1;
	}
	.heat-table .label {
		max-width: 260px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.colbtn {
		background: none;
		border: 0;
		font: inherit;
		color: inherit;
		cursor: pointer;
		text-align: center;
		padding: 0;
		text-transform: none;
		letter-spacing: 0;
		font-weight: 600;
	}
	th.current {
		color: var(--primary);
	}
	tr.total td {
		font-weight: 700;
		border-top: 2px solid var(--line);
	}
	.empty {
		text-align: center;
		padding: 40px;
	}
	@media (max-width: 980px) {
		.tiles {
			grid-template-columns: repeat(2, 1fr);
		}
		.main-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
