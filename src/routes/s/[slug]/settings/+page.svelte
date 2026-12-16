<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { onMount, untrack } from 'svelte';
	import { api } from '$lib/api';
	import CopyField from '$lib/components/CopyField.svelte';
	import { timeZones } from '$lib/time';

	let { data } = $props();
	const study = $derived(data.bundle.study);
	const slug = $derived(study.slug);

	const initial = untrack(() => data.bundle.study);
	let form = $state({
		name: initial.name,
		place: initial.place,
		organization: initial.organization,
		description: initial.description,
		timezone: initial.timezone,
		targetPercent: Math.round(initial.targetOccupancy * 100),
		stallLengthM: initial.stallLengthM,
		published: initial.published
	});
	let zones = $state<string[]>([initial.timezone]);
	let busy = $state(false);
	let message = $state<{ kind: 'ok' | 'danger'; text: string } | null>(null);
	let volunteerLink = $state(untrack(() => data.shareLink));
	let newOrganizerLink = $state<string | null>(null);

	onMount(() => (zones = timeZones()));

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		try {
			await api(`/api/s/${slug}`, {
				method: 'PATCH',
				body: {
					name: form.name,
					place: form.place,
					organization: form.organization,
					description: form.description,
					timezone: form.timezone,
					targetOccupancy: Number(form.targetPercent) / 100,
					stallLengthM: Number(form.stallLengthM),
					published: form.published
				}
			});
			await invalidate('study:bundle');
			message = { kind: 'ok', text: 'Settings saved.' };
		} catch (err) {
			message = { kind: 'danger', text: (err as Error).message };
		} finally {
			busy = false;
		}
	}

	async function rotate(which: 'organizer' | 'volunteer') {
		const warn =
			which === 'organizer'
				? 'Replace the organizer link? The old link stops working everywhere except this browser.'
				: 'Replace the volunteer link? Volunteers with the old link will need the new one; counts already saved on their phones will be refused.';
		if (!confirm(warn)) return;
		const res = await api<{ link: string }>(`/api/s/${slug}/keys`, { body: { which } });
		if (which === 'volunteer') volunteerLink = res.link;
		else newOrganizerLink = res.link;
	}

	async function destroy() {
		const answer = prompt(
			`This deletes the study, its inventory and every count. Type the study name to confirm:\n${study.name}`
		);
		if (answer?.trim() !== study.name) return;
		await api(`/api/s/${slug}`, { method: 'DELETE' });
		await goto('/');
	}
</script>

<div class="layout">
	<form class="card stack" onsubmit={save}>
		<h2>Study details</h2>
		{#if message}<p class="notice {message.kind}" role="status">{message.text}</p>{/if}
		<div class="form-grid">
			<label class="field full"
				><span>Name</span><input bind:value={form.name} required maxlength="160" /></label
			>
			<label class="field"
				><span>Town or district</span><input
					bind:value={form.place}
					required
					maxlength="160"
				/></label
			>
			<label class="field"
				><span>Organization</span><input bind:value={form.organization} maxlength="160" /></label
			>
			<label class="field full">
				<span>Time zone</span>
				<select bind:value={form.timezone}
					>{#each zones as z (z)}<option value={z}>{z.replaceAll('_', ' ')}</option>{/each}</select
				>
				<span class="hint"
					>Changing it does not move existing sweeps; it changes how their times read.</span
				>
			</label>
			<label class="field full"
				><span>Question this study answers</span><textarea
					bind:value={form.description}
					maxlength="4000"
				></textarea></label
			>
			<label class="field">
				<span>Target occupancy (%)</span>
				<input type="number" min="50" max="100" step="1" bind:value={form.targetPercent} />
				<span class="hint">85% is the usual planning rule of thumb.</span>
			</label>
			<label class="field">
				<span>Space length for unmarked curb (m)</span>
				<input type="number" min="3" max="12" step="0.1" bind:value={form.stallLengthM} />
				<span class="hint">6.1 m is 20 ft. Used for estimates only.</span>
			</label>
		</div>
		<label class="check">
			<input type="checkbox" bind:checked={form.published} />
			Publish: anyone with the study address can see results, the report and the open data
		</label>
		<div><button class="btn primary" type="submit" disabled={busy}>Save settings</button></div>
	</form>

	<div class="stack">
		<section class="card stack">
			<h2>Volunteer link</h2>
			<p class="muted small">
				Send this to people who will count. It opens the count screen and the results.
			</p>
			{#if volunteerLink}<CopyField label="Volunteer link" value={volunteerLink} />{/if}
			<div>
				<button class="btn small" onclick={() => rotate('volunteer')}>Replace volunteer link</button
				>
			</div>
		</section>
		<section class="card stack">
			<h2>Organizer link</h2>
			<p class="muted small">
				Stored only as a hash, so it cannot be shown again. If it leaked, replace it here; this
				browser stays signed in.
			</p>
			{#if newOrganizerLink}
				<p class="notice warn small">
					Save this new organizer link now. It will not be shown again.
				</p>
				<CopyField label="New organizer link" value={newOrganizerLink} />
			{/if}
			<div>
				<button class="btn small" onclick={() => rotate('organizer')}>Replace organizer link</button
				>
			</div>
		</section>
		<section class="card stack">
			<h2>This device</h2>
			<form method="POST" action={`/s/${slug}/leave`}>
				<button class="btn small" type="submit">Forget this study on this device</button>
			</form>
		</section>
		<section class="card stack danger-zone">
			<h2>Delete study</h2>
			<p class="muted small">
				Removes the inventory, every sweep and every count. This cannot be undone.
			</p>
			<div><button class="btn danger small" onclick={destroy}>Delete study…</button></div>
		</section>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
		gap: 16px;
		align-items: start;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
	}
	.danger-zone {
		border-color: #f3c3c0;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
