/** #5142 F4: the admin skills form carries no years, last-used or rating, and an edit keeps the private text. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';

vi.mock('#lib/admin-api.ts', () => ({
	listSkills: vi.fn(),
	createSkill: vi.fn(),
	updateSkill: vi.fn(),
	deleteSkill: vi.fn(),
}));

import AdminSkillsPage from '../../routes/admin/skills/+page.svelte';
import { listSkills, updateSkill, createSkill } from '#lib/admin-api.ts';

const row = {
	id: 7,
	created_at: '2026-01-01T00:00:00Z',
	skill_name: 'Rust',
	category: 'Languages',
	years_experience: 4,
	last_used: '2026',
	self_rating: 5,
	evidence: 'Stored evidence',
	honest_notes: 'Stored notes',
};

beforeEach(() => {
	vi.mocked(listSkills).mockReset().mockResolvedValue([row]);
	vi.mocked(updateSkill).mockReset().mockResolvedValue(row);
	vi.mocked(createSkill).mockReset().mockResolvedValue(row);
});

async function openEdit() {
	const view = render(AdminSkillsPage);
	await fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
	return view;
}

describe('admin skills page', () => {
	it('shows no years or rating on the card', async () => {
		const { container } = render(AdminSkillsPage);
		await screen.findByText('Rust');
		expect(container.textContent).not.toMatch(/\byrs?\b|Rating/);
	});

	it('labels the category field "Area" and has no years, last-used or rating inputs', async () => {
		await openEdit();
		expect(screen.getByLabelText('Area')).toHaveValue('Languages');
		expect(screen.queryByLabelText(/years|last used|rating/i)).not.toBeInTheDocument();
	});

	it('sends the stored evidence and honest_notes back unchanged on edit', async () => {
		await openEdit();
		await fireEvent.input(screen.getByLabelText('Skill Name'), { target: { value: 'Rust 2' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(updateSkill).toHaveBeenCalledTimes(1));
		expect(vi.mocked(updateSkill).mock.calls[0]).toStrictEqual([
			7,
			{ skill_name: 'Rust 2', category: 'Languages', evidence: 'Stored evidence', honest_notes: 'Stored notes' },
		]);
	});

	it('creates with the four remaining fields only', async () => {
		render(AdminSkillsPage);
		await fireEvent.click(await screen.findByRole('button', { name: '+ Add New' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Save' }));
		await waitFor(() => expect(createSkill).toHaveBeenCalledTimes(1));
		expect(vi.mocked(createSkill).mock.calls[0][0]).toStrictEqual({
			skill_name: '', category: '', evidence: '', honest_notes: '',
		});
	});
});
