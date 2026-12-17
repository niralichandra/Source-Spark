import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ContributionHeatmap from './ContributionHeatmap';

describe('ContributionHeatmap', () => {
  it('lays out days in week columns starting on Sunday, with intensity levels', () => {
    // 2026-01-06 is a Tuesday: the first column gets two empty cells before it.
    const calendar = { start: '2026-01-06', counts: [0, 1, 2, 3, 10, 0, 0, 4], total: 20 };
    const { container } = render(<ContributionHeatmap calendar={calendar} />);

    const weeks = container.querySelectorAll('.heatmap__week');
    expect(weeks).toHaveLength(2);
    expect(weeks[0].querySelectorAll('.heatmap__cell--empty')).toHaveLength(2);
    expect(container.querySelector('[title="10 contributions on 2026-01-10"]')).toHaveClass('heatmap__cell--4');
    expect(container.querySelector('[title="0 contributions on 2026-01-06"]')).toHaveClass('heatmap__cell--0');
    expect(screen.getByText('20 contributions in the last year')).toBeInTheDocument();
  });

  it('renders nothing without data', () => {
    const { container } = render(<ContributionHeatmap calendar={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
