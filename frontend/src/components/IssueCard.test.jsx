import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import IssueCard from './IssueCard';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }));
vi.mock('../api', () => ({ default: api, getErrorMessage: () => 'error' }));

const issue = {
  _id: 'issue-1',
  title: 'Fix typo in README',
  number: 42,
  url: 'https://github.com/acme/tool/issues/42',
  repo: { fullName: 'acme/tool', url: 'https://github.com/acme/tool', stars: 1500, language: ['Go'] },
  labels: [{ name: 'good first issue', color: '7057ff' }],
  availability: 'open',
  commentCount: 3,
  lastActivityAt: new Date().toISOString(),
  analysis: {
    difficulty: 2,
    effort: 'hours',
    skills: ['Go', 'Markdown'],
    summary: 'Correct a spelling mistake in the README.',
  },
};

describe('IssueCard', () => {
  beforeEach(() => {
    api.get.mockResolvedValue({ data: { issue: [], project: [] } });
    api.post.mockResolvedValue({ data: {} });
  });

  it('shows the AI analysis: summary, difficulty, effort and skills', () => {
    renderWithProviders(<IssueCard issue={issue} />);

    expect(screen.getByText('Correct a spelling mistake in the README.')).toBeInTheDocument();
    expect(screen.getByText('Easy')).toBeInTheDocument();
    expect(screen.getByText('A few hours')).toBeInTheDocument();
    expect(screen.getByText('Markdown')).toBeInTheDocument();
    expect(screen.getByText('Available')).toBeInTheDocument();
  });

  it('links the title to the detail page and the button to GitHub', () => {
    renderWithProviders(<IssueCard issue={issue} />);

    expect(screen.getByRole('link', { name: /Fix typo in README/ })).toHaveAttribute('href', '/dashboard/issues/issue-1');
    expect(screen.getByRole('link', { name: /Open on GitHub/ })).toHaveAttribute('href', issue.url);
  });

  it('logs an "open" interaction when going to GitHub', async () => {
    renderWithProviders(<IssueCard issue={issue} context="test" />);
    await userEvent.click(screen.getByRole('link', { name: /Open on GitHub/ }));

    expect(api.post).toHaveBeenCalledWith('/me/interactions', {
      itemType: 'issue',
      itemId: 'issue-1',
      action: 'open',
      context: 'test',
    });
  });

  it('shows recommendation reasons and a working "Not for me" button', async () => {
    const onDismiss = vi.fn();
    renderWithProviders(
      <IssueCard issue={{ ...issue, recommendation: { reasons: ['Uses Go, one of your languages'] } }} onDismiss={onDismiss} />
    );

    expect(screen.getByText('Uses Go, one of your languages')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Not for me/ }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders without analysis and without a dismiss button by default', () => {
    renderWithProviders(<IssueCard issue={{ ...issue, analysis: undefined }} />);

    expect(screen.queryByText('Easy')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Not for me/ })).not.toBeInTheDocument();
  });
});
