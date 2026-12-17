import { FiExternalLink, FiMessageSquare, FiStar } from 'react-icons/fi';
import { compactNumber, timeAgo } from '../lib/format';
import SaveButton from './SaveButton';
import { recordInteraction } from '../hooks/useSaved';

const AVAILABILITY = {
  open: { label: 'Available', className: 'status-chip--open' },
  claimed: { label: 'Claimed', className: 'status-chip--claimed' },
  in_progress: { label: 'PR open', className: 'status-chip--progress' },
  stale: { label: 'Stale', className: 'status-chip--stale' },
};

// GitHub label colors are hex without '#'. Use them as an accent, keeping text readable on the dark theme.
const labelStyle = (color) => (/^[0-9a-f]{6}$/i.test(color || '') ? { '--label-color': `#${color}` } : undefined);

function IssueCard({ issue, context = 'issues' }) {
  const status = AVAILABILITY[issue.availability] || AVAILABILITY.open;
  const logOpen = () => recordInteraction('issue', issue._id, 'open', context);

  return (
    <article className="issue-card glass-card">
      <div className="issue-card__save">
        <SaveButton itemType="issue" itemId={issue._id} label={`issue "${issue.title}"`} />
      </div>
      <div className="issue-card__repo">
        <a href={issue.repo?.url} target="_blank" rel="noreferrer">
          {issue.repo?.fullName}
        </a>
        <span title="Repository stars">
          <FiStar /> {compactNumber(issue.repo?.stars)}
        </span>
        {issue.repo?.language?.[0] ? <span>{issue.repo.language[0]}</span> : null}
      </div>

      <h3 className="issue-card__title">
        <a href={issue.url} target="_blank" rel="noreferrer" onClick={logOpen}>
          {issue.title} <span className="issue-card__number">#{issue.number}</span>
        </a>
      </h3>

      {issue.labels?.length ? (
        <div className="label-row">
          {issue.labels.slice(0, 6).map((label) => (
            <span key={label.name} className="gh-label" style={labelStyle(label.color)}>
              {label.name}
            </span>
          ))}
        </div>
      ) : null}

      <div className="issue-card__footer">
        <span className={`status-chip ${status.className}`}>{status.label}</span>
        <span title="Comments">
          <FiMessageSquare /> {issue.commentCount}
        </span>
        <span>Active {timeAgo(issue.lastActivityAt)}</span>
        <a href={issue.url} target="_blank" rel="noreferrer" className="link-chip issue-card__open" onClick={logOpen}>
          Open on GitHub <FiExternalLink />
        </a>
      </div>
    </article>
  );
}

export default IssueCard;
