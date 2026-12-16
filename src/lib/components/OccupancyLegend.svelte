<script lang="ts">
	import { NOT_COUNTED, OCCUPANCY_CLASSES } from '$lib/scale';

	let { title = 'Share of spaces occupied' }: { title?: string } = $props();
</script>

<div class="legend" role="group" aria-label={title}>
	<span class="title">{title}</span>
	{#each OCCUPANCY_CLASSES as c (c.label)}
		<span class="item"><span class="line" style:background={c.color}></span>{c.label}</span>
	{/each}
	<span class="item"
		><span class="line dashed" style:border-color={NOT_COUNTED.color}
		></span>{NOT_COUNTED.label}</span
	>
</div>

<style>
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		align-items: center;
		font-size: 0.8rem;
		color: var(--ink-2);
	}
	.title {
		font-weight: 700;
		color: var(--muted);
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}
	.item {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.line {
		width: 18px;
		height: 5px;
		border-radius: 3px;
		display: inline-block;
	}
	.line.dashed {
		height: 0;
		border-top: 3px dashed;
		border-radius: 0;
	}
</style>
