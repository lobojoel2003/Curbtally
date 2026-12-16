<script lang="ts">
	import { OCCUPANCY_CLASSES } from '$lib/scale';

	let { data } = $props();
	const demo = $derived(data.studies.find((s) => s.isDemo));
	const others = $derived(data.studies.filter((s) => !s.isDemo));

	// A stylised downtown: four streets, each block face coloured by how full it is.
	const faces = [
		{ d: 'M40 86h96', c: 1 },
		{ d: 'M156 86h96', c: 3 },
		{ d: 'M272 86h88', c: 4 },
		{ d: 'M40 114h96', c: 2 },
		{ d: 'M156 114h96', c: 4 },
		{ d: 'M272 114h88', c: 3 },
		{ d: 'M40 206h96', c: 0 },
		{ d: 'M156 206h96', c: 2 },
		{ d: 'M272 206h88', c: 1 },
		{ d: 'M40 234h96', c: 0 },
		{ d: 'M156 234h96', c: 1 },
		{ d: 'M272 234h88', c: 2 },
		{ d: 'M136 134v52', c: 2 },
		{ d: 'M164 134v52', c: 1 },
		{ d: 'M252 134v52', c: 3 },
		{ d: 'M280 134v52', c: 0 }
	];
</script>

<svelte:head>
	<title>Curbtally · volunteer parking counts that add up to a parking study</title>
</svelte:head>

<section class="hero">
	<div class="container hero-grid">
		<div>
			<p class="kicker on-dark">Parking occupancy studies, run by volunteers</p>
			<h1>Count the curb. Settle the parking debate with data.</h1>
			<p class="lede">
				Merchants say there is nowhere to park while lots sit half empty. Curbtally lets a Main
				Street program, a planning office or a few neighbours run the same study a consultant would:
				inventory every block face once, walk count sweeps at set hours with a phone, and get
				hour-by-hour occupancy maps and a council-ready report.
			</p>
			<div class="row">
				<a class="btn accent" href="/new">Start a study</a>
				{#if demo}
					<a class="btn ghost-light" href={`/s/${demo.slug}`}>Explore the demo study</a>
				{/if}
			</div>
		</div>
		<figure class="illustration" aria-label="Illustration: block faces coloured by occupancy">
			<svg viewBox="0 0 400 320" role="img">
				<title>Block faces coloured by how full they are</title>
				<rect x="0" y="0" width="400" height="320" rx="18" fill="#17303e" />
				<g fill="#22404f">
					<rect x="40" y="20" width="96" height="58" rx="4" />
					<rect x="156" y="20" width="96" height="58" rx="4" />
					<rect x="272" y="20" width="88" height="58" rx="4" />
					<rect x="40" y="134" width="88" height="64" rx="4" />
					<rect x="172" y="134" width="72" height="64" rx="4" />
					<rect x="288" y="134" width="72" height="64" rx="4" />
					<rect x="40" y="242" width="96" height="58" rx="4" />
					<rect x="156" y="242" width="96" height="58" rx="4" />
					<rect x="272" y="242" width="88" height="58" rx="4" />
				</g>
				<g stroke-linecap="round" stroke-width="7" fill="none">
					{#each faces as f, i (i)}
						<path d={f.d} stroke={OCCUPANCY_CLASSES[f.c].color} />
					{/each}
				</g>
				<g font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#cfd9e0">
					<text x="44" y="104">MAIN ST</text>
					<text x="44" y="224">5TH ST</text>
				</g>
				<g transform="translate(244 270)">
					<rect width="140" height="38" rx="8" fill="#ffffff" />
					<text x="12" y="16" font-family="system-ui, sans-serif" font-size="10" fill="#5b6670"
						>Peak · Sat 12:00</text
					>
					<text
						x="12"
						y="31"
						font-family="system-ui, sans-serif"
						font-size="13"
						font-weight="800"
						fill="#10212b">71% full · 186 open</text
					>
				</g>
			</svg>
		</figure>
	</div>
</section>

<section class="container steps">
	<h2>How a study works</h2>
	<ol class="step-list">
		<li>
			<span class="num">1</span>
			<h3>Draw and inventory</h3>
			<p>
				Outline the study area on OpenStreetMap, then trace each block face and lot once. Record
				spaces, time limits, accessible stalls and who owns each lot. Unmarked curbs get an estimate
				from their length.
			</p>
		</li>
		<li>
			<span class="num">2</span>
			<h3>Schedule sweeps</h3>
			<p>
				Pick count days and start times, say every two hours from 8 AM to 6 PM on a Thursday and a
				Saturday. Group them into periods so a later round can be compared with the baseline.
			</p>
		</li>
		<li>
			<span class="num">3</span>
			<h3>Count with a phone</h3>
			<p>
				Volunteers open a link, walk their route and tap plus or minus for each block face. Counts
				are saved on the phone and sync when there is signal, so dead zones lose nothing.
			</p>
		</li>
		<li>
			<span class="num">4</span>
			<h3>Report what you found</h3>
			<p>
				Curbtally builds hour-by-hour occupancy maps, the peak-hour summary and a PDF report with
				its method spelled out, plus CSV and GeoJSON to publish as open data.
			</p>
		</li>
	</ol>
</section>

<section class="container why">
	<div class="card why-card">
		<div>
			<h2>Why count?</h2>
			<p>
				<a
					href="https://es.mainstreet.org/the-latest/news/main-spotlight-understanding-the-parking-debate"
					>Main Street America</a
				>
				calls data collection the most important factor in judging whether a downtown has a parking problem,
				and suggests repeating counts every two to three years. Thousands of towns have reformed parking
				rules, and every change starts with a council debate that real counts can inform.
			</p>
			<p class="muted small">
				Before-and-after periods show what a rule change actually did, with the same method both
				times.
			</p>
		</div>
		<ul class="facts">
			<li>
				<strong>Works offline</strong><span
					>Install it to the home screen; counts queue until there is signal.</span
				>
			</li>
			<li>
				<strong>No accounts</strong><span
					>Share one link with organizers and another with volunteers.</span
				>
			</li>
			<li><strong>Open data</strong><span>CSV and GeoJSON exports under CC BY 4.0.</span></li>
			<li>
				<strong>Self-hosted</strong><span
					>One Docker image with Postgres and PostGIS. AGPL licensed.</span
				>
			</li>
		</ul>
	</div>
</section>

{#if data.studies.length}
	<section class="container published">
		<h2>Published studies</h2>
		<div class="study-grid">
			{#each [...(demo ? [demo] : []), ...others] as s (s.slug)}
				<a class="card study" href={`/s/${s.slug}`}>
					<div class="row">
						<strong>{s.name}</strong>
						{#if s.isDemo}<span class="badge demo">Demo · simulated</span>{/if}
					</div>
					<span class="muted">{s.place}{s.organization ? ` · ${s.organization}` : ''}</span>
					<span class="small tabular">
						{s.spaces.toLocaleString('en-US')} spaces · {s.facilities} faces and lots · {s.sweeps} sweeps
					</span>
				</a>
			{/each}
		</div>
	</section>
{/if}

<style>
	.hero {
		background: var(--ink);
		color: #fff;
		padding: 56px 0 64px;
	}
	.hero-grid {
		display: grid;
		grid-template-columns: 1.1fr 0.9fr;
		gap: 48px;
		align-items: center;
	}
	.hero h1 {
		font-size: clamp(2rem, 4.2vw, 3rem);
		letter-spacing: -0.025em;
		margin-bottom: 16px;
	}
	.kicker.on-dark {
		color: var(--accent);
	}
	.lede {
		font-size: 1.08rem;
		color: #d5dde3;
		max-width: 600px;
		margin-bottom: 24px;
	}
	.ghost-light {
		background: transparent;
		color: #fff;
		border-color: rgb(255 255 255 / 0.35);
	}
	.ghost-light:hover {
		background: rgb(255 255 255 / 0.08);
		color: #fff;
	}
	.illustration {
		margin: 0;
	}
	.illustration svg {
		width: 100%;
		height: auto;
		display: block;
		box-shadow: 0 20px 50px rgb(0 0 0 / 0.35);
		border-radius: 18px;
	}
	.steps {
		padding-top: 48px;
	}
	.step-list {
		list-style: none;
		padding: 0;
		margin: 20px 0 0;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 16px;
	}
	.step-list li {
		background: var(--surface);
		border: 1px solid var(--line-2);
		border-radius: var(--radius);
		padding: 20px;
	}
	.step-list p {
		color: var(--ink-2);
		font-size: 0.92rem;
		margin: 0;
	}
	.num {
		display: inline-grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 50%;
		background: var(--accent);
		color: #1d1600;
		font-weight: 800;
		margin-bottom: 10px;
	}
	.why {
		padding-top: 32px;
	}
	.why-card {
		display: grid;
		grid-template-columns: 1.2fr 1fr;
		gap: 32px;
	}
	.facts {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 12px;
	}
	.facts li {
		display: grid;
		gap: 2px;
		padding-left: 14px;
		border-left: 3px solid var(--accent);
	}
	.facts span {
		color: var(--muted);
		font-size: 0.9rem;
	}
	.published {
		padding-top: 40px;
	}
	.study-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
		gap: 16px;
	}
	.study {
		display: grid;
		gap: 6px;
		text-decoration: none;
		color: var(--ink);
	}
	.study:hover {
		border-color: var(--primary);
		color: var(--ink);
	}
	@media (max-width: 900px) {
		.hero-grid,
		.why-card {
			grid-template-columns: 1fr;
		}
		.step-list {
			grid-template-columns: repeat(2, 1fr);
		}
	}
	@media (max-width: 560px) {
		.step-list {
			grid-template-columns: 1fr;
		}
	}
</style>
