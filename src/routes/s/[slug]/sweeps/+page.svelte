<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { api } from '$lib/api';
	import { clockLabel, formatDate, formatTime, localDateKey } from '$lib/time';
	import type { Sweep } from '$lib/types';

	let { data } = $props();
	const study = $derived(data.bundle.study);
	const slug = $derived(study.slug);
	const tz = $derived(study.timezone);
	const periods = $derived(data.bundle.periods);
	const activeFacilities = $derived(data.bundle.facilities.filter((f) => f.spaces > 0).length);

	const countedBySweep = $derived.by(() => {
		const m = new Map<string, number>();
		const ids = new Set(data.bundle.facilities.filter((f) => f.spaces > 0).map((f) => f.id));
		for (const c of data.bundle.counts)
			if (c.occupied != null && ids.has(c.facilityId))
				m.set(c.sweepId, (m.get(c.sweepId) ?? 0) + 1);
		return m;
	});

	function sweepsFor(periodId: string) {
		const groups = new Map<string, Sweep[]>();
		for (const s of data.bundle.sweeps.filter((x) => x.periodId === periodId)) {
			const d = localDateKey(s.startsAt, tz);
			groups.set(d, [...(groups.get(d) ?? []), s]);
		}
		return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
	}

	// Scheduling form.
	let periodId = $state('');
	let date = $state(new Date().toISOString().slice(0, 10));
	let start = $state('08:00');
	let end = $state('18:00');
	let every = $state(120);
	let custom = $state('');
	let busy = $state(false);
	let message = $state<{ kind: 'ok' | 'danger'; text: string } | null>(null);
	$effect(() => {
		if (!periodId && periods[0]) periodId = periods[0].id;
	});

	const toMin = (hm: string) => {
		const [h, m] = hm.split(':').map(Number);
		return h * 60 + m;
	};
	const toHm = (min: number) =>
		`${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

	const times = $derived.by(() => {
		if (custom.trim())
			return custom
				.split(/[\s,;]+/)
				.map((t) => t.trim())
				.filter((t) => /^\d{1,2}:\d{2}$/.test(t))
				.map((t) => toHm(toMin(t)))
				.filter((t) => toMin(t) < 24 * 60);
		const out: string[] = [];
		if (!start || !end || every < 15) return out;
		for (let m = toMin(start); m <= toMin(end) && out.length < 48; m += every) out.push(toHm(m));
		return out;
	});

	function flash(kind: 'ok' | 'danger', text: string) {
		message = { kind, text };
	}

	async function schedule(e: SubmitEvent) {
		e.preventDefault();
		if (!times.length) return;
		busy = true;
		try {
			const created = await api<Sweep[]>(`/api/s/${slug}/sweeps`, {
				body: { periodId, date, times }
			});
			await invalidate('study:bundle');
			flash(
				'ok',
				created.length
					? `Scheduled ${created.length} sweeps on ${formatDate(`${date}T12:00:00Z`, 'UTC')}.`
					: 'Those sweeps already exist.'
			);
		} catch (err) {
			flash('danger', (err as Error).message);
		} finally {
			busy = false;
		}
	}

	async function patchSweep(id: string, body: Partial<Pick<Sweep, 'locked' | 'note'>>) {
		try {
			await api(`/api/s/${slug}/sweeps/${id}`, { method: 'PATCH', body });
			await invalidate('study:bundle');
		} catch (err) {
			flash('danger', (err as Error).message);
		}
	}

	async function deleteSweep(s: Sweep) {
		const n = countedBySweep.get(s.id) ?? 0;
		if (
			!confirm(
				`Delete the ${formatTime(s.startsAt, tz)} sweep on ${formatDate(s.startsAt, tz)}${n ? ` and its ${n} counts` : ''}?`
			)
		)
			return;
		await api(`/api/s/${slug}/sweeps/${s.id}`, { method: 'DELETE' });
		await invalidate('study:bundle');
	}

	let newPeriod = $state('');
	let newPeriodDescription = $state('');
	async function addPeriod(e: SubmitEvent) {
		e.preventDefault();
		try {
			const p = await api<{ id: string }>(`/api/s/${slug}/periods`, {
				body: { name: newPeriod, description: newPeriodDescription }
			});
			newPeriod = '';
			newPeriodDescription = '';
			await invalidate('study:bundle');
			periodId = p.id;
		} catch (err) {
			flash('danger', (err as Error).message);
		}
	}

	let editing = $state<string | null>(null);
	let editName = $state('');
	let editDescription = $state('');
	async function savePeriod(id: string) {
		try {
			await api(`/api/s/${slug}/periods/${id}`, {
				method: 'PATCH',
				body: { name: editName, description: editDescription }
			});
			editing = null;
			await invalidate('study:bundle');
		} catch (err) {
			flash('danger', (err as Error).message);
		}
	}
	async function deletePeriod(id: string, name: string) {
		if (!confirm(`Delete the period “${name}” with all of its sweeps and counts?`)) return;
		try {
			await api(`/api/s/${slug}/periods/${id}`, { method: 'DELETE' });
			await invalidate('study:bundle');
		} catch (err) {
			flash('danger', (err as Error).message);
		}
	}
</script>

<div class="layout">
	<div class="main">
		{#if message}<p class="notice {message.kind}" role="status">{message.text}</p>{/if}
		{#if !activeFacilities}
			<p class="notice warn">
				The inventory is empty. <a href={`/s/${slug}/inventory`}>Add block faces and lots</a> before the
				first sweep.
			</p>
		{/if}

		{#each periods as p (p.id)}
			{@const groups = sweepsFor(p.id)}
			<section class="card period">
				{#if editing === p.id}
					<div class="form-grid">
						<label class="field"
							><span>Name</span><input bind:value={editName} maxlength="80" /></label
						>
						<label class="field full"
							><span>Description</span><textarea bind:value={editDescription} maxlength="2000"
							></textarea></label
						>
					</div>
					<div class="row">
						<button class="btn primary small" onclick={() => savePeriod(p.id)}>Save</button>
						<button class="btn ghost small" onclick={() => (editing = null)}>Cancel</button>
					</div>
				{:else}
					<div class="row">
						<div>
							<p class="kicker">Period</p>
							<h2>{p.name}</h2>
						</div>
						<span class="spacer"></span>
						<button
							class="btn ghost small"
							onclick={() => (
								(editing = p.id),
								(editName = p.name),
								(editDescription = p.description)
							)}>Edit</button
						>
						{#if periods.length > 1}<button
								class="btn ghost small danger"
								onclick={() => deletePeriod(p.id, p.name)}>Delete</button
							>{/if}
					</div>
					{#if p.description}<p class="muted">{p.description}</p>{/if}
				{/if}

				{#if !groups.length}
					<p class="muted small">No sweeps yet. Schedule some with the form.</p>
				{/if}
				{#each groups as [day, sweeps] (day)}
					<h3 class="day">{formatDate(sweeps[0].startsAt, tz)}</h3>
					<table class="data">
						<thead>
							<tr
								><th>Start</th><th>Progress</th><th>Note</th><th class="num">Locked</th><th
								></th></tr
							>
						</thead>
						<tbody>
							{#each sweeps as s (s.id)}
								{@const n = countedBySweep.get(s.id) ?? 0}
								<tr>
									<td class="tabular nowrap">{formatTime(s.startsAt, tz)}</td>
									<td>
										<div class="progress" aria-label={`${n} of ${activeFacilities} counted`}>
											<span style:width={`${activeFacilities ? (n / activeFacilities) * 100 : 0}%`}
											></span>
										</div>
										<span class="small muted tabular">{n} / {activeFacilities}</span>
									</td>
									<td>
										<input
											class="note"
											value={s.note}
											maxlength="500"
											placeholder="Weather, events…"
											aria-label="Note"
											onchange={(e) =>
												patchSweep(s.id, { note: (e.currentTarget as HTMLInputElement).value })}
										/>
									</td>
									<td class="num">
										<input
											type="checkbox"
											checked={s.locked}
											aria-label="Lock sweep"
											title="A locked sweep accepts no more counts"
											onchange={(e) =>
												patchSweep(s.id, { locked: (e.currentTarget as HTMLInputElement).checked })}
										/>
									</td>
									<td class="num"
										><button
											class="btn ghost small"
											aria-label="Delete sweep"
											onclick={() => deleteSweep(s)}>✕</button
										></td
									>
								</tr>
							{/each}
						</tbody>
					</table>
				{/each}
			</section>
		{/each}
	</div>

	<aside class="side">
		<form class="card stack" onsubmit={schedule}>
			<h2>Schedule sweeps</h2>
			<label class="field">
				<span>Period</span>
				<select bind:value={periodId}
					>{#each periods as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select
				>
			</label>
			<label class="field"><span>Date</span><input type="date" bind:value={date} required /></label>
			<div class="form-grid three">
				<label class="field"
					><span>First</span><input type="time" bind:value={start} step="900" /></label
				>
				<label class="field"
					><span>Last</span><input type="time" bind:value={end} step="900" /></label
				>
				<label class="field">
					<span>Every</span>
					<select bind:value={every}>
						<option value={60}>1 hr</option>
						<option value={90}>1.5 hr</option>
						<option value={120}>2 hr</option>
						<option value={180}>3 hr</option>
					</select>
				</label>
			</div>
			<label class="field">
				<span>Or list times <em class="muted">(optional)</em></span>
				<input bind:value={custom} placeholder="07:30, 12:00, 17:30" />
			</label>
			<div class="chips" aria-live="polite">
				{#each times as t (t)}<span class="badge tabular">{clockLabel(toMin(t))}</span>{/each}
			</div>
			<p class="small muted">Times are in {tz.replaceAll('_', ' ')}.</p>
			<button class="btn primary" type="submit" disabled={busy || !times.length || !periodId}
				>Add {times.length} {times.length === 1 ? 'sweep' : 'sweeps'}</button
			>
		</form>

		<form class="card stack" onsubmit={addPeriod}>
			<h2>Add a period</h2>
			<p class="small muted">
				Count again after a change, such as new time limits or a new lot, to compare before and
				after.
			</p>
			<label class="field"
				><span>Name</span><input
					bind:value={newPeriod}
					required
					maxlength="80"
					placeholder="After 3-hour limits"
				/></label
			>
			<label class="field"
				><span>Description</span><input
					bind:value={newPeriodDescription}
					maxlength="2000"
					placeholder="Counts in the spring after the change"
				/></label
			>
			<button class="btn" type="submit">Add period</button>
		</form>
	</aside>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: 1fr 340px;
		gap: 20px;
		align-items: start;
	}
	.main > * + * {
		margin-top: 16px;
	}
	.side {
		position: sticky;
		top: calc(var(--header-h) + 12px);
	}
	.period h2 {
		margin: 0;
	}
	.day {
		margin: 18px 0 6px;
		font-size: 0.95rem;
	}
	.nowrap {
		white-space: nowrap;
	}
	.progress {
		height: 6px;
		background: var(--line-2);
		border-radius: 3px;
		overflow: hidden;
		width: 120px;
		display: inline-block;
		vertical-align: middle;
		margin-right: 8px;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--primary);
	}
	.note {
		min-height: 30px !important;
		padding: 4px 8px !important;
		font-size: 0.85rem !important;
	}
	.three {
		grid-template-columns: repeat(3, 1fr);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
		.side {
			position: static;
			order: -1;
		}
	}
</style>
