<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '$lib/api';
	import CopyField from '$lib/components/CopyField.svelte';
	import { timeZones } from '$lib/time';
	import type { Study } from '$lib/types';

	let name = $state('');
	let place = $state('');
	let organization = $state('');
	let description = $state('');
	let timezone = $state('UTC');
	let zones = $state<string[]>(['UTC']);
	let busy = $state(false);
	let problem = $state<string | null>(null);
	let created = $state<{ study: Study; organizerLink: string; volunteerLink: string } | null>(null);
	let saved = $state(false);

	onMount(() => {
		zones = timeZones();
		timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	});

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		problem = null;
		try {
			created = await api('/api/studies', {
				body: { name, place, organization, description, timezone }
			});
		} catch (err) {
			problem = (err as Error).message;
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>Start a study · Curbtally</title></svelte:head>

<div class="container page">
	{#if !created}
		<p class="kicker">New study</p>
		<h1>Start a parking study</h1>
		<p class="muted intro">
			A study is one area you want to understand, such as a downtown or a commercial strip. You can
			change any of this later.
		</p>
		<form class="card form-grid" onsubmit={submit}>
			<label class="field full">
				<span>Study name</span>
				<input
					name="name"
					bind:value={name}
					required
					maxlength="160"
					placeholder="Downtown parking study 2027"
				/>
			</label>
			<label class="field">
				<span>Town or district</span>
				<input
					name="place"
					bind:value={place}
					required
					maxlength="160"
					placeholder="Maple Falls, Iowa"
				/>
			</label>
			<label class="field">
				<span>Organization <em class="muted">(optional)</em></span>
				<input
					name="organization"
					bind:value={organization}
					maxlength="160"
					placeholder="Maple Falls Main Street"
				/>
			</label>
			<label class="field full">
				<span>Time zone</span>
				<select name="timezone" bind:value={timezone}>
					{#each zones as z (z)}<option value={z}>{z.replaceAll('_', ' ')}</option>{/each}
				</select>
				<span class="hint">Sweep times are scheduled and reported in this zone.</span>
			</label>
			<label class="field full">
				<span>What question is this study answering? <em class="muted">(optional)</em></span>
				<textarea
					name="description"
					bind:value={description}
					maxlength="4000"
					placeholder="Merchants report a shortage of parking near the farmers market. Is there one, and when?"
				></textarea>
			</label>
			{#if problem}<p class="notice danger full" role="alert">{problem}</p>{/if}
			<div class="full row">
				<button class="btn primary" type="submit" disabled={busy}
					>{busy ? 'Creating…' : 'Create study'}</button
				>
				<span class="muted small">No account needed. You will get two private links.</span>
			</div>
		</form>
	{:else}
		<p class="kicker">Study created</p>
		<h1>Save these two links</h1>
		<div class="card stack">
			<p>
				Curbtally has no accounts. Instead, <strong>{created.study.name}</strong> has two private links.
				This browser is already signed in as organizer.
			</p>
			<div class="link-block">
				<h2>Organizer link</h2>
				<p class="muted small">
					Full control: inventory, schedule, settings and reports. Keep it to yourself and a
					co-organizer. It is stored only as a hash, so if you lose it you can only replace it from
					a browser that is still signed in.
				</p>
				<CopyField label="Organizer link" value={created.organizerLink} />
			</div>
			<div class="link-block">
				<h2>Volunteer link</h2>
				<p class="muted small">
					Lets people enter counts and see results. Send it to your volunteers. You can find it
					again in Settings, and replace it at any time.
				</p>
				<CopyField label="Volunteer link" value={created.volunteerLink} />
			</div>
			<label class="check"
				><input type="checkbox" bind:checked={saved} /> I have saved the organizer link somewhere safe</label
			>
			<div class="row">
				<a
					class="btn primary"
					class:disabled={!saved}
					aria-disabled={!saved}
					href={`/s/${created.study.slug}/inventory`}
					onclick={(e) => !saved && e.preventDefault()}>Continue to the inventory</a
				>
			</div>
		</div>
	{/if}
</div>

<style>
	.page {
		max-width: 760px;
		padding-top: 36px;
	}
	.intro {
		max-width: 620px;
	}
	.link-block {
		border-top: 1px solid var(--line-2);
		padding-top: 14px;
	}
	.link-block h2 {
		font-size: 1rem;
		margin-bottom: 4px;
	}
	a.disabled {
		opacity: 0.5;
		pointer-events: auto;
		cursor: not-allowed;
	}
	@media (max-width: 640px) {
		:global(.form-grid) {
			grid-template-columns: 1fr;
		}
	}
</style>
