<script lang="ts">
	import { page } from '$app/state';

	let { data, children } = $props();

	const tabs = $derived.by(() => {
		if (data.locked) return [];
		const role = data.bundle.role;
		const base = `/s/${data.bundle.study.slug}`;
		const list = [{ href: base, label: 'Results' }];
		if (role === 'organizer') {
			list.push({ href: `${base}/inventory`, label: 'Inventory' });
			list.push({ href: `${base}/sweeps`, label: 'Sweeps' });
		}
		if (role !== 'viewer') list.push({ href: `${base}/count`, label: 'Count' });
		list.push({ href: `${base}/report`, label: 'Report' });
		if (role === 'organizer') list.push({ href: `${base}/settings`, label: 'Settings' });
		return list;
	});
	const roleLabel = {
		organizer: 'Organizer',
		volunteer: 'Volunteer',
		viewer: 'Public view'
	} as const;
	const fullBleed = $derived(
		['/s/[slug]/count', '/s/[slug]/inventory'].includes(page.route.id ?? '')
	);
</script>

<svelte:head>
	<title>{data.locked ? data.name : data.bundle.study.name} · Curbtally</title>
	{#if !data.locked && data.bundle.study.published}
		<meta name="description" content={`Parking occupancy counts for ${data.bundle.study.place}.`} />
	{/if}
</svelte:head>

{#if data.locked}
	<div class="container locked">
		<div class="card">
			<p class="kicker">Private study</p>
			<h1>{data.name}</h1>
			<p class="muted">{data.place}</p>
			<p>
				This study has not been published yet. Open the organizer or volunteer link you were sent,
				or paste it here.
			</p>
			<form method="POST" action={`/s/${data.slug}/unlock`} class="row">
				<label class="visually-hidden" for="key">Link or key</label>
				<input
					id="key"
					name="key"
					required
					autocomplete="off"
					placeholder="https://…/s/{data.slug}/k/…"
				/>
				<button class="btn primary" type="submit">Open</button>
			</form>
			{#if data.unlockFailed}<p class="notice danger" role="alert">
					That link or key does not open this study.
				</p>{/if}
		</div>
	</div>
{:else}
	{@const study = data.bundle.study}
	<div class="study-head">
		<div class="container head-inner">
			<div class="title">
				<div class="row">
					<h1>{study.name}</h1>
					{#if study.isDemo}<span class="badge demo">Demo · simulated counts</span>{/if}
					{#if !study.published && data.bundle.role !== 'viewer'}<span class="badge">Private</span
						>{/if}
				</div>
				<p class="muted">{study.place}{study.organization ? ` · ${study.organization}` : ''}</p>
			</div>
			<span class="badge role" title="What this browser can do">{roleLabel[data.bundle.role]}</span>
		</div>
		<nav class="container tabs" aria-label="Study">
			{#each tabs as t (t.href)}
				<a href={t.href} aria-current={page.url.pathname === t.href ? 'page' : undefined}
					>{t.label}</a
				>
			{/each}
		</nav>
	</div>
	<div class:container={!fullBleed} class="study-body" class:full={fullBleed}>
		{@render children()}
	</div>
{/if}

<style>
	.locked {
		max-width: 620px;
		padding-top: 56px;
	}
	.locked form {
		flex-wrap: nowrap;
	}
	.study-head {
		background: var(--surface);
		border-bottom: 1px solid var(--line-2);
	}
	.head-inner {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding-top: 18px;
	}
	.title {
		flex: 1;
		min-width: 0;
	}
	.title h1 {
		font-size: 1.45rem;
		margin: 0;
	}
	.title p {
		margin: 2px 0 0;
	}
	.role {
		margin-top: 6px;
	}
	.tabs {
		display: flex;
		gap: 4px;
		overflow-x: auto;
		margin-top: 10px;
		scrollbar-width: none;
	}
	.tabs a {
		padding: 10px 12px 11px;
		color: var(--muted);
		text-decoration: none;
		font-weight: 650;
		font-size: 0.92rem;
		border-bottom: 3px solid transparent;
		white-space: nowrap;
	}
	.tabs a:hover {
		color: var(--ink);
	}
	.tabs a[aria-current='page'] {
		color: var(--ink);
		border-bottom-color: var(--accent);
	}
	.study-body {
		padding-top: 20px;
	}
	.study-body.full {
		padding-top: 0;
	}
</style>
