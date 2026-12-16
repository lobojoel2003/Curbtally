<script lang="ts" module>
	export interface ChartSeries {
		key: string;
		label: string;
		color: string;
		points: { minutes: number; value: number; id?: string }[];
	}
</script>

<script lang="ts">
	import { pct } from '$lib/analysis';
	import { clockLabel } from '$lib/time';

	interface Props {
		series: ChartSeries[];
		target: number;
		height?: number;
		title: string;
		selectedId?: string | null;
		onpick?: (id: string) => void;
	}

	let { series, target, height = 260, title, selectedId = null, onpick }: Props = $props();

	let width = $state(640);
	let hoverX = $state<number | null>(null);
	let showTable = $state(false);

	const pad = { top: 16, right: 92, bottom: 30, left: 44 };
	const all = $derived(series.flatMap((s) => s.points));
	const domain = $derived.by(() => {
		if (!all.length) return { min: 0, max: 1 };
		let min = Math.min(...all.map((p) => p.minutes));
		let max = Math.max(...all.map((p) => p.minutes));
		if (max - min < 60) {
			min -= 30;
			max += 30;
		}
		return { min, max };
	});
	const maxV = $derived(Math.max(1, ...all.map((p) => p.value)));
	const innerW = $derived(Math.max(100, width - pad.left - pad.right));
	const innerH = $derived(height - pad.top - pad.bottom);
	const x = (m: number) => pad.left + ((m - domain.min) / (domain.max - domain.min)) * innerW;
	const y = (v: number) => pad.top + innerH - (v / maxV) * innerH;
	const ticks = $derived.by(() => {
		const span = domain.max - domain.min;
		const step = span <= 6 * 60 ? 60 : span <= 12 * 60 ? 120 : 180;
		const out: number[] = [];
		for (let m = Math.ceil(domain.min / step) * step; m <= domain.max; m += step) out.push(m);
		return out;
	});
	const yTicks = $derived(Array.from({ length: Math.floor(maxV / 0.25) + 1 }, (_, i) => i * 0.25));
	const times = $derived([...new Set(all.map((p) => p.minutes))].sort((a, b) => a - b));
	const hovered = $derived.by(() => {
		if (hoverX == null || !times.length) return null;
		const m = domain.min + ((hoverX - pad.left) / innerW) * (domain.max - domain.min);
		return times.reduce((best, t) => (Math.abs(t - m) < Math.abs(best - m) ? t : best), times[0]);
	});
	const path = (pts: { minutes: number; value: number }[]) =>
		pts
			.map((p, i) => `${i ? 'L' : 'M'}${x(p.minutes).toFixed(1)},${y(p.value).toFixed(1)}`)
			.join('');

	// Direct labels at line ends, nudged so they never overlap.
	const ends = $derived.by(() => {
		const out = series
			.filter((s) => s.points.length)
			.map((s) => ({ key: s.key, label: s.label, y: y(s.points[s.points.length - 1].value) }))
			.sort((a, b) => a.y - b.y);
		for (let i = 1; i < out.length; i++)
			if (out[i].y - out[i - 1].y < 14) out[i].y = out[i - 1].y + 14;
		return out;
	});

	function move(e: PointerEvent) {
		const rect = (e.currentTarget as SVGElement).getBoundingClientRect();
		hoverX = e.clientX - rect.left;
	}
	function click() {
		if (hovered == null || !onpick) return;
		const hit = series.flatMap((s) => s.points).find((p) => p.minutes === hovered && p.id);
		if (hit?.id) onpick(hit.id);
	}
</script>

<figure class="chart">
	<figcaption class="row">
		<span class="cap">{title}</span>
		<span class="spacer"></span>
		<button class="btn ghost small" onclick={() => (showTable = !showTable)}
			>{showTable ? 'Show chart' : 'Show table'}</button
		>
	</figcaption>
	{#if series.length > 1}
		<div class="keys">
			{#each series as s (s.key)}<span><i style:background={s.color}></i>{s.label}</span>{/each}
		</div>
	{/if}
	{#if showTable}
		<table class="data">
			<thead
				><tr
					><th>Time</th>{#each series as s (s.key)}<th class="num">{s.label}</th>{/each}</tr
				></thead
			>
			<tbody>
				{#each times as t (t)}
					<tr>
						<td>{clockLabel(t)}</td>
						{#each series as s (s.key)}<td class="num"
								>{pct(s.points.find((p) => p.minutes === t)?.value)}</td
							>{/each}
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<div class="plot" bind:clientWidth={width}>
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the table view is the keyboard and screen reader alternative) -->
			<svg
				{width}
				{height}
				role="img"
				aria-label={title}
				onpointermove={move}
				onpointerleave={() => (hoverX = null)}
				onclick={click}
				onkeydown={() => {}}
				tabindex="-1"
			>
				{#each yTicks as v (v)}
					<line
						x1={pad.left}
						x2={pad.left + innerW}
						y1={y(v)}
						y2={y(v)}
						class:base={v === 0}
						class="grid"
					/>
					<text x={pad.left - 8} y={y(v) + 4} class="tick" text-anchor="end"
						>{Math.round(v * 100)}%</text
					>
				{/each}
				{#each ticks as t (t)}
					<text x={x(t)} y={height - 8} class="tick" text-anchor="middle"
						>{clockLabel(t).replace(':00', '')}</text
					>
				{/each}
				<line x1={pad.left} x2={pad.left + innerW} y1={y(target)} y2={y(target)} class="target" />
				<text x={pad.left + innerW + 6} y={y(target) + 4} class="target-label"
					>{pct(target)} target</text
				>
				{#each series as s (s.key)}
					<path d={path(s.points)} stroke={s.color} class="line" />
					{#each s.points as p (p.minutes)}
						<circle
							cx={x(p.minutes)}
							cy={y(p.value)}
							r={p.id && p.id === selectedId ? 6 : 4}
							fill={s.color}
							class="dot"
						/>
					{/each}
				{/each}
				{#if series.length > 1 && series.length <= 4}
					{#each ends as e (e.key)}
						<text
							x={pad.left + innerW + 6}
							y={e.y + (Math.abs(e.y - y(target)) < 10 ? 14 : 4)}
							class="end">{e.label}</text
						>
					{/each}
				{/if}
				{#if hovered != null}
					<line x1={x(hovered)} x2={x(hovered)} y1={pad.top} y2={pad.top + innerH} class="cross" />
				{/if}
			</svg>
			{#if hovered != null}
				<div class="tip" style:left={`${Math.min(x(hovered) + 12, width - 180)}px`}>
					<strong>{clockLabel(hovered)}</strong>
					{#each series as s (s.key)}
						{@const p = s.points.find((q) => q.minutes === hovered)}
						{#if p}<div class="tip-row">
								<i style:background={s.color}></i>{s.label}<span>{pct(p.value)}</span>
							</div>{/if}
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</figure>

<style>
	.chart {
		margin: 0;
	}
	.cap {
		font-weight: 700;
	}
	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 14px;
		font-size: 0.8rem;
		color: var(--ink-2);
		margin: 4px 0;
	}
	.keys i,
	.tip i {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		margin-right: 6px;
		vertical-align: -1px;
	}
	.plot {
		position: relative;
		width: 100%;
	}
	svg {
		display: block;
		overflow: visible;
		cursor: crosshair;
		touch-action: pan-y;
	}
	svg:focus {
		outline: none;
	}
	.grid {
		stroke: #e7e7e7;
		stroke-width: 1;
	}
	.grid.base {
		stroke: #c2c2c2;
	}
	.tick {
		font-size: 11px;
		fill: #666666;
		font-variant-numeric: tabular-nums;
	}
	.target {
		stroke: #666666;
		stroke-dasharray: 5 4;
		stroke-width: 1.2;
	}
	.target-label,
	.end {
		font-size: 11px;
		fill: #333333;
	}
	.line {
		fill: none;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.dot {
		stroke: #ffffff;
		stroke-width: 2;
	}
	.cross {
		stroke: #9aa3ad;
		stroke-width: 1;
	}
	.tip {
		position: absolute;
		top: 8px;
		min-width: 160px;
		background: #ffffff;
		border: 1px solid var(--line);
		border-radius: 8px;
		box-shadow: var(--shadow);
		padding: 8px 10px;
		font-size: 0.8rem;
		pointer-events: none;
	}
	.tip-row {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.tip-row span {
		margin-left: auto;
		padding-left: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
</style>
