<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Curbtally</title></svelte:head>

<div class="container wrap">
	<div class="card">
		<p class="kicker">Error {page.status}</p>
		<h1>
			{page.status === 404
				? 'Nothing here'
				: page.status === 403
					? 'You need a link for this'
					: 'Something went wrong'}
		</h1>
		<p>{page.error?.message}</p>
		<a class="btn" href="/">Back to Curbtally</a>
	</div>
</div>

<style>
	.wrap {
		max-width: 640px;
		padding-top: 64px;
	}
</style>
