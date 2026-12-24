/** #5123: the save toast says whether the role was updated or created. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';

vi.mock('#lib/admin-api.ts', () => ({
	listExperience: vi.fn(),
	createExperience: vi.fn(),
	updateExperience: vi.fn(),
	deleteExperience: vi.fn(),
}));

import AdminExperiencePage from '../../routes/admin/experience/+page.svelte';
import { listExperience, createExperience, updateExperience } from '#lib/admin-api.ts';
import { emptyExperienceForm } from '#lib/admin-experience-form.ts';

const row = { ...emptyExperienceForm(), id: 3, created_at: '2026-01-01', company_name: 'Acme', title: 'Engineer' };

beforeEach(() => {
	vi.mocked(listExperience).mockReset().mockResolvedValue([row]);
	vi.mocked(updateExperience).mockReset().mockResolvedValue(row);
	vi.mocked(createExperience).mockReset().mockResolvedValue(row);
});

async function save(open: string) {
	render(AdminExperiencePage);
	await fireEvent.click(await screen.findByRole('button', { name: open }));
	await fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
}

describe('admin experience toast', () => {
	it('says "Experience updated" after an update', async () => {
		await save('Edit');
		expect(await screen.findByText(/^Experience (updated|created)$/)).toHaveTextContent('Experience updated');
		expect(updateExperience).toHaveBeenCalledTimes(1);
	});

	it('says "Experience created" after a create', async () => {
		await save('+ Add New');
		expect(await screen.findByText(/^Experience (updated|created)$/)).toHaveTextContent('Experience created');
		expect(createExperience).toHaveBeenCalledTimes(1);
	});
});
