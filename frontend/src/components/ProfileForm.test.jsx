import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProfileForm from './ProfileForm';

const detected = {
  languages: [{ name: 'Go', weight: 0.6 }, { name: 'Python', weight: 0.4 }],
  experience: 'intermediate',
  experienceReasons: ['3 merged pull requests to other projects'],
};

describe('ProfileForm', () => {
  it('pre-fills from the profile and marks languages detected from GitHub', () => {
    render(<ProfileForm profile={{ languages: ['Go'], detected }} onSubmit={() => {}} />);

    expect(screen.getByRole('button', { name: /^Go/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Python/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getAllByText('GitHub')).toHaveLength(2);
    expect(screen.getByText(/3 merged pull requests/)).toBeInTheDocument();
    // Experience falls back to the detected level.
    expect(screen.getByRole('radio', { name: /Intermediate/ })).toBeChecked();
  });

  it('submits the chosen values', async () => {
    const onSubmit = vi.fn();
    render(<ProfileForm profile={{ languages: ['Go'] }} onSubmit={onSubmit} submitLabel="Save" />);

    await userEvent.click(screen.getByRole('button', { name: /^Rust/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Go/ })); // deselect
    await userEvent.click(screen.getByRole('radio', { name: /Advanced/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Documentation' }));
    await userEvent.selectOptions(screen.getByLabelText('Time per week'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSubmit).toHaveBeenCalledWith({
      languages: ['Rust'],
      experience: 'advanced',
      interests: ['documentation'],
      hoursPerWeek: 10,
      goal: 'first-pr',
    });
  });

  it('allows at most 10 languages', async () => {
    const many = ['JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Java', 'C++', 'C#', 'Ruby', 'PHP'];
    render(<ProfileForm profile={{ languages: many }} onSubmit={() => {}} />);

    expect(screen.getByRole('button', { name: /^Kotlin/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Go/ })).toBeEnabled(); // selected ones can still be removed
  });
});
