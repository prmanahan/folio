<!--
  SkillsPillMatrix — the skills list on /resume, grouped by area.
  One heading per `category`, in order of first appearance; every skill renders as the same neutral pill.
-->
<script lang="ts">
	import type { Skill } from '#lib/types.ts';

	interface Props {
		skills: Skill[];
	}

	let { skills }: Props = $props();

	// A Map keeps insertion order and takes any free-text category, "constructor" included.
	// The blank area is seeded first, so those skills list ahead of any heading (as in the AI prompt).
	const areas = $derived.by(() => {
		const groups = new Map<string, Skill[]>([['', []]]);
		for (const skill of skills) {
			const area = skill.category.trim() ? skill.category : '';
			const group = groups.get(area);
			if (group) group.push(skill);
			else groups.set(area, [skill]);
		}
		return [...groups].filter(([, areaSkills]) => areaSkills.length > 0);
	});
</script>

<div class="pill-matrix" data-testid="skills-pill-matrix">
	{#each areas as [area, areaSkills] (area)}
		<div class="area">
			{#if area}
				<h3 class="area-label">{area}</h3>
			{/if}
			<ul class="pills" role="list" aria-label={area ? `${area} skills` : 'Skills'}>
				{#each areaSkills as skill (skill.id)}
					<li class="pill">{skill.skill_name}</li>
				{/each}
			</ul>
		</div>
	{/each}
</div>

<style>
	.pill-matrix {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.area {
		display: flex;
		flex-direction: column;
		gap: 0.625rem;
	}

	.area-label {
		font-family: var(--font-heading);
		font-size: 0.75rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--color-accent-light);
		margin: 0;
		overflow-wrap: anywhere;
	}

	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		list-style: none;
		margin: 0;
		padding: 0;
	}

	/* Names keep their own casing ("mTLS") and wrap rather than widen the page. */
	.pill {
		font-family: var(--font-body);
		font-size: 0.8125rem;
		line-height: 1.4;
		padding: 0.25rem 0.625rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-btn);
		color: var(--color-text);
		max-width: 100%;
		overflow-wrap: anywhere;
	}
</style>
