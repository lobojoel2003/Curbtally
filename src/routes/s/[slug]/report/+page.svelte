<script lang="ts">
	import { analyze, pct } from '$lib/analysis';
	import { comparisonFindings, inventorySentence, periodFindings } from '$lib/findings';
	import { formatDate, formatTime } from '$lib/time';

	let { data } = $props();
	const bundle = $derived(data.bundle);
	const study = $derived(bundle.study);
	const analysis = $derived(analyze(bundle));
	let periodId = $state('');
	let compareId = $state('');
	$effect(() => {
		if (!periodId)
			periodId = (analysis.periods.find((p) => p.peak) ?? analysis.periods[0])?.period.id ?? '';
	});
	const summary = $derived(analysis.periods.find((p) => p.period.id === periodId) ?? null);
	const compare = $derived(
		compareId ? (analysis.periods.find((p) => p.period.id === compareId) ?? null) : null
	);
	const query = $derived(
		new URLSearchParams({
			...(periodId ? { period: periodId } : {}),
			...(compareId ? { compare: compareId } : {})
		}).toString()
	);
	const base = $derived(`/s/${study.slug}`);
</script>

<div class="layout">
	<section class="card stack">
		<p class="kicker">Council-ready report</p>
		<h2>PDF report</h2>
		<p class="muted">
			A printable report with the key findings, the peak-hour map, occupancy through the day, a
			breakdown by type and time limit, the method in plain language and an appendix listing every
			block face and lot.
		</p>
		<div class="form-grid">
			<label class="field">
				<span>Period</span>
				<select bind:value={periodId}>
					{#each analysis.periods as p (p.period.id)}<option value={p.period.id}
							>{p.period.name}</option
						>{/each}
				</select>
			</label>
			<label class="field">
				<span>Compare with <em class="muted">(before and after)</em></span>
				<select bind:value={compareId}>
					<option value="">No comparison</option>
					{#each analysis.periods.filter((p) => p.period.id !== periodId) as p (p.period.id)}<option
							value={p.period.id}>{p.period.name}</option
						>{/each}
				</select>
			</label>
		</div>
		<div class="row">
			<a class="btn primary" href={`${base}/report.pdf?${query}`} target="_blank" rel="noopener"
				>Open PDF</a
			>
			<a class="btn" href={`${base}/report.pdf?${query}&download=1`}>Download</a>
		</div>
		{#if study.isDemo}<p class="notice warn small">
				The demo report is marked as simulated data on every page.
			</p>{/if}
	</section>

	<section class="card stack">
		<h2>Preview of the findings</h2>
		{#if summary}
			<ul class="findings">
				<li>{inventorySentence(analysis, bundle.facilities)}</li>
				{#each periodFindings(study, analysis, summary, bundle.facilities) as f, i (i)}<li>
						{f}
					</li>{/each}
				{#if compare}
					{#each comparisonFindings(summary, compare, bundle.facilities, analysis.target) as f, i (i)}<li
						>
							{f}
						</li>{/each}
				{/if}
			</ul>
			{#if summary.peak}
				<p class="small muted">
					Peak: {pct(summary.peak.occupancy)} at {formatTime(
						summary.peak.sweep.startsAt,
						study.timezone
					)} on
					{formatDate(summary.peak.sweep.startsAt, study.timezone)}.
				</p>
			{/if}
		{/if}
	</section>

	<section class="card stack">
		<h2>Open data</h2>
		<p class="muted">
			Publish the counts alongside the report so anyone can check the numbers. Files are shared
			under
			<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>; volunteer names are left
			out.
		</p>
		<ul class="files">
			<li>
				<a href={`${base}/data/counts.csv`}>counts.csv</a><span
					>One row per block face per sweep: spaces, vehicles parked, occupancy.</span
				>
			</li>
			<li>
				<a href={`${base}/data/inventory.csv`}>inventory.csv</a><span
					>Every block face and lot with its regulations.</span
				>
			</li>
			<li>
				<a href={`${base}/data/inventory.geojson`}>inventory.geojson</a><span
					>The same inventory with geometry, for GIS tools.</span
				>
			</li>
		</ul>
	</section>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
		gap: 16px;
		align-items: start;
	}
	.layout > :first-child {
		grid-column: 1 / -1;
	}
	h2 {
		margin: 0;
	}
	.findings {
		padding-left: 18px;
		margin: 0;
	}
	.findings li + li {
		margin-top: 6px;
	}
	.findings li::marker {
		color: var(--accent);
	}
	.files {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 10px;
	}
	.files li {
		display: grid;
	}
	.files a {
		font-family: var(--mono);
		font-weight: 600;
	}
	.files span {
		color: var(--muted);
		font-size: 0.85rem;
	}
</style>
