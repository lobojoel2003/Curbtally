<script lang="ts">
	interface Props {
		value: string;
		label: string;
		id?: string;
	}
	let { value, label, id = `copy-${Math.random().toString(36).slice(2, 8)}` }: Props = $props();
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			const el = document.getElementById(id) as HTMLInputElement | null;
			el?.select();
			document.execCommand?.('copy');
		}
		copied = true;
		setTimeout(() => (copied = false), 1800);
	}
</script>

<div class="copy">
	<label class="visually-hidden" for={id}>{label}</label>
	<input
		{id}
		type="text"
		readonly
		{value}
		onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}
	/>
	<button class="btn small" type="button" onclick={copy} aria-live="polite"
		>{copied ? 'Copied' : 'Copy'}</button
	>
</div>

<style>
	.copy {
		display: flex;
		gap: 6px;
	}
	input {
		font-family: var(--mono);
		font-size: 0.82rem !important;
		background: var(--soft) !important;
	}
	button {
		min-width: 70px;
	}
</style>
