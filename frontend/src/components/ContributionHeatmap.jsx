const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 0-4 intensity levels, relative to this person's own busiest days (like GitHub's graph). */
const levelsFor = (counts) => {
  const active = counts.filter((count) => count > 0).sort((a, b) => a - b);
  if (active.length === 0) return () => 0;
  const at = (fraction) => active[Math.min(active.length - 1, Math.floor(fraction * active.length))];
  const [q1, q2, q3] = [at(0.25), at(0.5), at(0.75)];
  return (count) => {
    if (count === 0) return 0;
    if (count <= q1) return 1;
    if (count <= q2) return 2;
    if (count <= q3) return 3;
    return 4;
  };
};

/**
 * GitHub's public contribution calendar: one column per week, one cell per day.
 * @param {{ calendar: { start: string, counts: number[], total: number } }} props
 */
function ContributionHeatmap({ calendar }) {
  if (!calendar?.counts?.length) return null;

  const start = new Date(`${calendar.start}T00:00:00Z`);
  const offset = start.getUTCDay(); // GitHub weeks start on Sunday
  const cells = [...Array(offset).fill(null), ...calendar.counts];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  const level = levelsFor(calendar.counts);

  const dateFor = (weekIndex, dayIndex) => new Date(start.getTime() + (weekIndex * 7 + dayIndex - offset) * DAY_MS);
  const monthLabels = weeks.map((week, weekIndex) => {
    const firstDay = dateFor(weekIndex, 0);
    return firstDay.getUTCDate() <= 7 ? MONTHS[firstDay.getUTCMonth()] : '';
  });

  return (
    <figure className="heatmap" aria-label={`${calendar.total} contributions in the last year`}>
      <div className="heatmap__scroll">
        <div className="heatmap__months" aria-hidden="true">
          {monthLabels.map((label, index) => <span key={index}>{label}</span>)}
        </div>
        <div className="heatmap__grid" role="img" aria-label={`${calendar.total} contributions in the last year`}>
          {weeks.map((week, weekIndex) => (
            <div key={weekIndex} className="heatmap__week">
              {week.map((count, dayIndex) =>
                count === null ? (
                  <i key={dayIndex} className="heatmap__cell heatmap__cell--empty" />
                ) : (
                  <i
                    key={dayIndex}
                    className={`heatmap__cell heatmap__cell--${level(count)}`}
                    title={`${count} contribution${count === 1 ? '' : 's'} on ${dateFor(weekIndex, dayIndex).toISOString().slice(0, 10)}`}
                  />
                )
              )}
            </div>
          ))}
        </div>
      </div>
      <figcaption className="heatmap__caption">
        <span>{calendar.total.toLocaleString()} contributions in the last year</span>
        <span className="heatmap__legend" aria-hidden="true">
          Less {[0, 1, 2, 3, 4].map((value) => <i key={value} className={`heatmap__cell heatmap__cell--${value}`} />)} More
        </span>
      </figcaption>
    </figure>
  );
}

export default ContributionHeatmap;
