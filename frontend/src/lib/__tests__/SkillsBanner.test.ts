import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/svelte';
import SkillsBanner from '#lib/components/SkillsBanner.svelte';
import type { Skill } from '#lib/types.ts';

const make = (n: number): Skill[] =>
	Array.from({ length: n }, (_, i) => ({ id: i + 1, skill_name: `Skill ${i + 1}`, category: `Area ${i % 7}` }));

const names = (c: HTMLElement) => [...c.querySelectorAll('.skill-name')].map((el) => el.textContent);

describe('SkillsBanner', () => {
	it('shows every skill, whatever its category', () => {
		const { container } = render(SkillsBanner, { props: { skills: make(44) } });
		expect(new Set(names(container)).size).toBe(44);
	});

	it('keeps two identical halves so the -50% loop is seamless', () => {
		for (const n of [1, 5, 6, 20, 44]) {
			const { container, unmount } = render(SkillsBanner, { props: { skills: make(n) } });
			const all = names(container);
			expect(all.length % 2).toBe(0);
			expect(all.slice(0, all.length / 2)).toEqual(all.slice(all.length / 2));
			unmount();
		}
	});

	it('does not repeat a 44-skill list inside a half', () => {
		const { container } = render(SkillsBanner, { props: { skills: make(44) } });
		expect(names(container)).toHaveLength(88);
	});

	it('renders no track for no skills', () => {
		const { container } = render(SkillsBanner, { props: { skills: [] } });
		expect(container.querySelector('.banner-track')).toBeNull();
	});
});
