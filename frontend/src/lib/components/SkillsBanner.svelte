<script lang="ts">
	import type { Skill } from '#lib/types.ts';
	import { onMount } from 'svelte';

	interface Props {
		skills: Skill[];
	}

	let { skills }: Props = $props();

	// Seamless loop: the track animates translateX(0) → translateX(-50%).
	// For the loop to be gapless, each half of the track must be wider than the
	// viewport, so a short list is repeated within a half. 6 or more skills make at
	// least 40 items. Fewer than 6 get 10 copies, so as few as 10 items (1 skill),
	// which may not fill a wide screen.
	let reps = $derived(skills.length < 6 ? 10 : Math.ceil(40 / skills.length));
	let halfItems = $derived(Array.from({ length: reps }, () => skills).flat());

	// Scroll speed is fixed in CSS (px per second), so the duration follows the
	// measured half width; a fixed duration would speed up as the list grows.
	let trackWidth = $state(0);

	// Intersection Observer to stop/resume scrolling when off-screen.
	// Default isVisible = true so the animation starts immediately on mount —
	// the observer only pauses it after the banner has left the viewport.
	let bannerEl: HTMLElement | undefined = $state(undefined);
	let isVisible = $state(true);

	onMount(() => {
		if (!bannerEl) return;

		const observer = new IntersectionObserver(
			(entries) => {
				isVisible = entries[0].isIntersecting;
			},
			// rootMargin keeps the banner "visible" until it's fully off-screen,
			// preventing an immediate pause on first mount when the hero is tall.
			{ threshold: 0, rootMargin: '200px 0px 200px 0px' }
		);

		observer.observe(bannerEl);

		return () => observer.disconnect();
	});
</script>

<!--
  SkillsBanner — conveyor belt marquee at the bottom of the hero
  aria-hidden: accessible skills surface lives on /resume (SkillsPillMatrix).
  This is purely decorative/visual brand reinforcement.
-->
<div
	class="skills-banner"
	aria-hidden="true"
	bind:this={bannerEl}
>
	{#if skills.length > 0}
		<div
			class="banner-track"
			class:paused={!isVisible}
			bind:offsetWidth={trackWidth}
			style:--banner-half={trackWidth ? trackWidth / 2 : null}
		>
			<!-- Two identical halves: at -50% the second sits where the first started. -->
			{#each [...halfItems, ...halfItems] as skill}
				<span class="banner-item">
					<span class="separator">◆</span>
					<span class="skill-name">{skill.skill_name}</span>
				</span>
			{/each}
		</div>
	{/if}
</div>

<style>
	.skills-banner {
		/* Per spec R2 the banner is a DOM sibling of .hero, in document flow,
		   not anchored to the hero box. It sits directly under the hero on the
		   landing page. The conveyor still runs wall-to-wall via 100vw. */
		position: relative;
		height: var(--banner-height);
		width: 100vw;
		/* Break out of any container max-width — conveyor runs wall-to-wall */
		margin-left: calc(50% - 50vw);
		overflow: hidden;
		background: rgba(176, 141, 87, 0.10);
		border-top: 1px solid rgba(176, 141, 87, 0.25);
		border-bottom: 1px solid rgba(176, 141, 87, 0.15);
		z-index: 3;
	}

	.banner-track {
		display: flex;
		align-items: center;
		width: max-content;
		height: 100%;
		/* Uses translateX — no layout recalculation, GPU composited */
		--banner-speed: 60; /* px per second */
		animation: conveyor calc(var(--banner-half, 6000) * 1s / var(--banner-speed)) linear infinite;
		will-change: transform;
	}

	/* Stop scrolling when banner is off-screen */
	.banner-track.paused {
		animation-play-state: paused;
	}

	/* Hover pause — desktop only, lets user read a skill name */
	@media (hover: hover) {
		.banner-track:hover {
			animation-play-state: paused;
		}
	}

	@keyframes conveyor {
		from { transform: translateX(0); }
		to   { transform: translateX(-50%); }
	}

	.banner-item {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0 0.625rem;
		white-space: nowrap;
	}

	.separator {
		color: var(--raw-brass);
		opacity: 0.5;
		font-size: 0.5rem;
		line-height: 1;
	}

	.skill-name {
		font-family: var(--font-heading);
		font-size: 0.625rem;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.14em;
		color: var(--color-text-ghost);
	}

	/* Tablet: slightly larger */
	@media (min-width: 768px) {
		.skills-banner {
			height: 2.75rem;
		}

		.banner-track {
			--banner-speed: 75;
		}

		.skill-name {
			font-size: 0.6875rem;
		}
	}

	/* Desktop: faster scroll */
	@media (min-width: 1024px) {
		.banner-track {
			--banner-speed: 90;
		}
	}

	/* Reduced motion: static, no scrolling, first set visible at left edge */
	@media (prefers-reduced-motion: reduce) {
		.banner-track {
			animation: none;
			will-change: auto;
		}
	}
</style>
