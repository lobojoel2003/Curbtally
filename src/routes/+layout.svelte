<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import { BUILD, buildLabel } from '$lib/build-info';

	let { children } = $props();
	const counting = $derived(page.route.id === '/s/[slug]/count');
</script>

<a class="skip" href="#main">Skip to content</a>

<header class="site" class:compact={counting}>
	<div class="container bar">
		<a class="brand" href="/" aria-label="Curbtally home">
			<img src="/favicon.svg" alt="" width="28" height="28" />
			<span>Curbtally</span>
		</a>
		<nav aria-label="Main">
			<a href="/method" class:current={page.url.pathname === '/method'}>Method</a>
			<a href="https://github.com/lobojoel2003/Curbtally" rel="noopener">Source</a>
			<a class="btn accent small" href="/new">Start a study</a>
		</nav>
	</div>
</header>

<main id="main">
	{@render children()}
</main>

{#if !counting}
	<footer class="site">
		<div class="container foot">
			<p>
				<strong>Curbtally</strong> is free software under the
				<a href="https://www.gnu.org/licenses/agpl-3.0.html">GNU AGPL</a>. Published counts are
				shared under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Basemap ©
				<a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.
			</p>
			<p class="build tabular" title={`Built ${BUILD.builtAt}`}>{buildLabel}</p>
		</div>
	</footer>
{/if}

<style>
	.skip {
		position: absolute;
		left: -9999px;
		top: 8px;
		z-index: 100;
		background: var(--surface);
		padding: 8px 12px;
		border-radius: var(--radius-sm);
	}
	.skip:focus {
		left: 8px;
	}
	header.site {
		position: sticky;
		top: 0;
		z-index: 20;
		background: var(--ink);
		color: #fff;
		height: var(--header-h);
	}
	header.site.compact {
		position: static;
	}
	.bar {
		display: flex;
		align-items: center;
		height: 100%;
		gap: 16px;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		color: #fff;
		text-decoration: none;
		font-weight: 800;
		font-size: 1.12rem;
		letter-spacing: -0.01em;
	}
	.brand img {
		border-radius: 7px;
		box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12);
	}
	nav {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 18px;
	}
	nav a:not(.btn) {
		color: #d5dde3;
		text-decoration: none;
		font-weight: 600;
		font-size: 0.92rem;
	}
	nav a:not(.btn):hover,
	nav a.current {
		color: #fff;
	}
	main {
		min-height: calc(100vh - var(--header-h) - 120px);
	}
	footer.site {
		border-top: 1px solid var(--line-2);
		margin-top: 48px;
		background: var(--surface);
	}
	.foot {
		display: flex;
		gap: 20px;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		padding-top: 20px;
		padding-bottom: 20px;
		font-size: 0.82rem;
		color: var(--muted);
	}
	.foot p {
		margin: 0;
		max-width: 720px;
	}
	.build {
		font-family: var(--mono);
		font-size: 0.75rem;
	}
	@media (max-width: 560px) {
		nav a[rel='noopener'] {
			display: none;
		}
	}
</style>
