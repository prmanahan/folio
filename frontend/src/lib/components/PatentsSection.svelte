<script lang="ts">
	import type { Patent } from '#lib/types.ts';

	let { patents }: { patents: Patent[] } = $props();
</script>

<section class="patents">
	<div class="container">
		<h2>Patents</h2>
		<p class="intro">
			Two granted US patents in enterprise software installation and distribution, as named inventor:
		</p>
		{#each patents as patent (patent.id)}
			<div class="patent-item">
				<p class="number">{patent.number}</p>
				<h3>{patent.title}</h3>
				<p class="grant">granted {patent.granted}, assigned to {patent.assignee}</p>
			</div>
		{/each}
	</div>
</section>

<style>
	.patents {
		padding: 3rem 0;
		border-top: 1px solid var(--color-border);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: 1.5rem;
		font-weight: 600;
		letter-spacing: 0.06em;
		color: var(--color-text);
		margin-bottom: 1.75rem;
	}

	.intro {
		color: var(--color-text-muted);
		font-size: 0.9rem;
	}

	.patent-item {
		padding: 1rem 0;
		border-bottom: 1px solid var(--color-border-subtle);
	}

	.patent-item:last-child {
		border-bottom: none;
	}

	.number {
		font-family: var(--font-mono);
		font-size: 0.75rem;
		color: var(--color-text-ghost);
	}

	h3 {
		font-family: var(--font-heading);
		font-size: 1.05rem;
		font-weight: 400;
		letter-spacing: 0.04em;
		color: var(--color-text);
	}

	.grant {
		color: var(--color-text-muted);
		font-size: 0.9rem;
		margin-top: 0.15rem;
	}
</style>
