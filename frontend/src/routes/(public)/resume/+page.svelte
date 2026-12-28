<script lang="ts">
	import { onMount } from 'svelte';
	import { api } from '#lib/api.ts';
	import type { Profile, Skill, Experience, Education, Patent } from '#lib/types.ts';
	import SkillsPillMatrix from '#lib/components/SkillsPillMatrix.svelte';
	import ExperienceSection from '#lib/components/ExperienceSection.svelte';
	import EducationSection from '#lib/components/EducationSection.svelte';
	import PatentsSection from '#lib/components/PatentsSection.svelte';

	let profile: Profile | null = $state(null);
	let skills: Skill[] = $state([]);
	let experiences: Experience[] = $state([]);
	let education: Education[] = $state([]);
	let patents: Patent[] = $state([]);
	let error: string | null = $state(null);
	let loading = $state(true);

	onMount(async () => {
		try {
			[profile, skills, experiences, education, patents] = await Promise.all([
				api.getProfile(),
				api.getSkills(),
				api.getExperience(),
				api.getEducation(),
				api.getPatents(),
			]);
		} catch (e) {
			error = e instanceof Error ? e.message : 'Failed to load';
		} finally {
			loading = false;
		}
	});
</script>

<svelte:head>
	<title>Resume — Peter Manahan</title>
</svelte:head>

<div class="resume-page">
	<div class="container page">
		<h1 class="page-heading">Resume</h1>

		{#if error}
			<p class="error">{error}</p>
		{:else if loading}
			<div class="loading" role="status" aria-busy="true" aria-label="Loading resume">
				<p class="loading-text">Loading…</p>
			</div>
		{:else}
			<!--
				Section order per amendment: Bio → Skills → Experience → Education → Patents.
				Each section has an `id` anchor for deep linking.
				ExperienceSection and EducationSection render their own <section> + <h2> internally —
				the .section-anchor wrapper provides the ID target without creating nested sections.
			-->

			<!-- Section 0: Bio (pitch_long) — rendered only if non-empty per spec
			     bounds expectation "empty pitch_long: /resume renders without
			     a broken bio section". -->
			{#if profile && profile.pitch_long && profile.pitch_long.trim().length > 0}
				<div class="section-anchor" id="bio" data-testid="resume-section-bio">
					<section aria-labelledby="bio-heading">
						<h2 id="bio-heading" class="section-heading">Bio</h2>
						<p class="bio-text">{profile.pitch_long}</p>
					</section>
				</div>
			{/if}

			<!-- Section 1: Skills -->
			<div class="section-anchor" id="skills" data-testid="resume-section-skills">
				<section aria-labelledby="skills-heading">
					<h2 id="skills-heading" class="section-heading">Skills</h2>
					{#if skills.length > 0}
						<SkillsPillMatrix {skills} />
					{:else}
						<p class="empty">No skills listed.</p>
					{/if}
				</section>
			</div>

			<!-- Section 2: Experience -->
			<div class="section-anchor" id="experience" data-testid="resume-section-experience">
				<ExperienceSection experiences={experiences} />
			</div>

			<!-- Section 3: Education -->
			<div class="section-anchor" id="education" data-testid="resume-section-education">
				<EducationSection education={education} />
			</div>

			<!-- Section 4: Patents — no anchor at all when the list is empty -->
			{#if patents.length > 0}
				<div class="section-anchor" id="patents" data-testid="resume-section-patents">
					<PatentsSection {patents} />
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.resume-page {
		padding-bottom: 4rem;
	}

	.page {
		padding-top: 2.5rem;
	}

	.page-heading {
		font-family: var(--font-heading);
		font-size: clamp(1.75rem, 4vw, 2.25rem);
		font-weight: 600;
		letter-spacing: 0.06em;
		color: var(--color-gold);
		margin-bottom: 2.5rem;
	}

	.section-anchor {
		/* Offset scroll-to-anchor by header height so content isn't hidden */
		scroll-margin-top: calc(var(--nav-height) + 1rem);
	}

	.section-heading {
		font-family: var(--font-heading);
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-text-ghost);
		margin-bottom: 1.25rem;
		padding-bottom: 0.5rem;
		border-bottom: 1px solid var(--color-border-subtle);
	}

	/* Keeps the Experience divider off the last row of skill pills. */
	#skills {
		margin-bottom: 2.5rem;
	}

	.loading {
		padding: 3rem 0;
	}

	.loading-text {
		color: var(--color-text-ghost);
		font-size: 0.875rem;
	}

	.error {
		color: var(--color-gap);
		font-size: 0.9375rem;
		padding: 2rem 0;
	}

	.empty {
		color: var(--color-text-ghost);
		font-size: 0.875rem;
		padding: 1rem 0;
	}

	.bio-text {
		font-size: 1rem;
		line-height: 1.7;
		color: var(--color-text);
		max-width: 64ch;
		white-space: pre-line;
		margin-bottom: 2.5rem;
	}
</style>
