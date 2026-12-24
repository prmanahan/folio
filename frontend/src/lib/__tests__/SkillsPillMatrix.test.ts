import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/svelte';
import SkillsPillMatrix from '#lib/components/SkillsPillMatrix.svelte';
import type { Skill } from '#lib/types.ts';

// Arrival order (id ascending) differs from alphabetical order, and the last row returns
// to the first area, so grouping has to follow first appearance.
const skills: Skill[] = [
	{ id: 1, skill_name: 'Rust', category: 'Languages' },
	{ id: 2, skill_name: 'Kubernetes', category: 'Cloud' },
	{ id: 3, skill_name: 'Threat modelling', category: 'Architecture' },
	{ id: 4, skill_name: 'Go', category: 'Languages' },
];

const headings = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('SkillsPillMatrix', () => {
	it('uses the category text as the heading, areas in order of first appearance', () => {
		render(SkillsPillMatrix, { props: { skills } });
		expect(headings()).toEqual(['Languages', 'Cloud', 'Architecture']);
	});

	it('lists each area’s skills under it, in arrival order', () => {
		render(SkillsPillMatrix, { props: { skills } });
		const languages = screen.getByRole('list', { name: 'Languages skills' });
		expect(within(languages).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Rust', 'Go']);
		expect(screen.getAllByRole('listitem')).toHaveLength(skills.length);
	});

	it('gives every pill the same single style, with no proficiency class or label', () => {
		render(SkillsPillMatrix, { props: { skills } });
		const classes = new Set(screen.getAllByRole('listitem').map((li) => li.className));
		expect(classes.size).toBe(1);
		expect(screen.queryByText(/^(strong|moderate|learning)$/i)).not.toBeInTheDocument();
	});

	it('renders a skill whatever its category, including names that collide with Object keys', () => {
		render(SkillsPillMatrix, {
			props: {
				skills: [
					{ id: 1, skill_name: 'Alpha', category: 'constructor' },
					{ id: 2, skill_name: 'Beta', category: '__proto__' },
					{ id: 3, skill_name: 'Gamma', category: 'gap' },
				],
			},
		});
		expect(headings()).toEqual(['constructor', '__proto__', 'gap']);
		expect(screen.getAllByRole('listitem')).toHaveLength(3);
	});

	it('renders a skill with an empty category without an empty heading', () => {
		render(SkillsPillMatrix, { props: { skills: [{ id: 1, skill_name: 'Alpha', category: '' }] } });
		expect(screen.getByText('Alpha')).toBeInTheDocument();
		expect(headings()).toEqual([]);
	});

	it('lists skills with a blank area first, before any area heading, as the AI prompt does', () => {
		render(SkillsPillMatrix, {
			props: {
				skills: [
					{ id: 1, skill_name: 'Alpha', category: 'Languages' },
					{ id: 2, skill_name: 'Beta', category: '' },
					{ id: 3, skill_name: 'Gamma', category: '  ' },
				],
			},
		});
		expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Beta', 'Gamma', 'Alpha']);
		expect(headings()).toEqual(['Languages']);
	});

	it('renders no areas for no skills', () => {
		render(SkillsPillMatrix, { props: { skills: [] } });
		expect(screen.queryAllByRole('list')).toHaveLength(0);
	});
});
