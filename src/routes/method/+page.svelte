<svelte:head><title>Method · Curbtally</title></svelte:head>

<div class="container page">
	<p class="kicker">Method</p>
	<h1>How a Curbtally parking study works</h1>
	<p class="lede">
		The method is the standard occupancy study that parking consultants run, broken into steps that
		volunteers can do. Every report Curbtally produces explains it again, with the numbers of that
		study filled in.
	</p>

	<section class="card">
		<h2>1. Define the study area</h2>
		<p>
			Draw the boundary around the streets and lots that matter to the question: usually the
			downtown core plus a block or two around it, because people will walk that far. Keep it to an
			area a few volunteers can walk in under an hour.
		</p>
	</section>

	<section class="card">
		<h2>2. Inventory every space once</h2>
		<p>
			A <strong>block face</strong> is one side of one street between two cross streets. Trace each along
			its curb, then record:
		</p>
		<ul>
			<li>
				the number of legal spaces (count marked stalls; for unmarked curb, Curbtally estimates from
				the length, 6.1 m or 20 ft per car by default, after you leave out driveways, hydrants and
				crosswalks),
			</li>
			<li>
				accessible spaces, the posted time limit and whether parking is free, paid or by permit,
			</li>
			<li>
				for off-street lots, the owner and who may park there: anyone, customers only, or private.
			</li>
		</ul>
		<p>Give faces a <strong>route</strong> label to split the walk between volunteers.</p>
	</section>

	<section class="card">
		<h2>3. Schedule sweeps</h2>
		<p>
			A <strong>sweep</strong> is one walk of the whole area starting at a set time. A typical study
			counts every two hours from 8 AM to 6 PM on a weekday and a Saturday, avoiding holidays and
			one-off events. Sweeps belong to a <strong>period</strong>: the baseline, and later a
			follow-up after a rule change, counted the same way so the two can be compared.
		</p>
	</section>

	<section class="card">
		<h2>4. Count</h2>
		<p>
			Volunteers open the volunteer link, pick the sweep and walk their route in order, counting
			parked vehicles in legal spaces on each face. Tapping plus and minus, or typing a number for
			big lots, saves the count on the phone at once. Counts sync whenever there is a signal; if two
			people count the same face, the later count wins.
		</p>
	</section>

	<section class="card">
		<h2>5. Read the results</h2>
		<dl>
			<dt>Occupancy</dt>
			<dd>Parked vehicles divided by legal spaces, over the faces and lots counted in a sweep.</dd>
			<dt>Coverage</dt>
			<dd>
				The share of the inventory's spaces counted in a sweep. Sweeps under 80% coverage are shown
				but kept out of the peak and averages.
			</dd>
			<dt>Peak</dt>
			<dd>
				The sweep with the highest overall occupancy, and the map of every face at that moment.
			</dd>
			<dt>Target</dt>
			<dd>
				85% by default: the usual rule of thumb for practical capacity, above which drivers start
				circling to find a space. Each study can set its own.
			</dd>
			<dt>Empty spaces</dt>
			<dd>Added up face by face, so an overfull block never hides an empty one next to it.</dd>
		</dl>
	</section>

	<section class="card">
		<h2>Data and licences</h2>
		<p>
			Counts and the inventory can be downloaded as CSV and GeoJSON and published under
			<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Geometry traced from the
			OpenStreetMap basemap derives from OpenStreetMap data, © OpenStreetMap contributors, under the
			<a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>. Volunteer names stay private.
			The software is free under the
			<a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU AGPL</a>.
		</p>
	</section>
</div>

<style>
	.page {
		max-width: 820px;
		padding-top: 36px;
	}
	.lede {
		font-size: 1.05rem;
		color: var(--ink-2);
		margin-bottom: 20px;
	}
	section + section {
		margin-top: 16px;
	}
	section h2 {
		font-size: 1.1rem;
	}
	ul {
		padding-left: 20px;
	}
	li + li {
		margin-top: 6px;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 18px;
		margin: 0;
	}
	dt {
		font-weight: 700;
	}
	dd {
		margin: 0;
		color: var(--ink-2);
	}
	@media (max-width: 560px) {
		dl {
			grid-template-columns: 1fr;
		}
	}
</style>
