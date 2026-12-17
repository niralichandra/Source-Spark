import { Link } from 'react-router-dom';
import { FiCheck, FiClock, FiExternalLink, FiMessageSquare, FiStar, FiX } from 'react-icons/fi';
import { compactNumber, timeAgo } from '../lib/format';
import SaveButton from './SaveButton';
import { recordInteraction } from '../hooks/useSaved';

const AVAILABILITY = {
  open: { label: 'Available', className: 'status-chip--open' },
  claimed: { label: 'Claimed', className: 'status-chip--claimed' },
  in_progress: { label: 'PR open', className: 'status-chip--progress' },
  stale: { label: 'Stale', className: 'status-chip--stale' },
};

const DIFFICULTY_LABELS = { 1: 'Trivial', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Expert' };

const EFFORT_LABELS = { hours: 'A few hours', day: 'About a day', days: 'A few days', 'week+': 'A week or more' };

// GitHub label colors are hex without '#'. Use them as an accent, keeping text readable on the dark theme.
const labelStyle = (color) => (/^[0-9a-f]{6}$/i.test(color || '') ? { '--label-color': `#${color}` } : undefined);

function DifficultyBadge({ level }) {
  return (
    <span className={`difficulty-badge difficulty-badge--${level}`} title={`AI-estimated difficulty: ${level} of 5`}>
      <span className="difficulty-dots" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((dot) => (
          <i key={dot} className={dot <= level ? 'on' : ''} />
        ))}
      </span>
      {DIFFICULTY_LABELS[level]}
    </span>
  );
}

/**
 * @param {object} props
 * @param {object} props.issue
 * @param {string} [props.context]       where the card is shown (for interaction logging)
 * @param {() => void} [props.onDismiss]  shows a "Not for me" button (recommendations)
 */
function IssueCard({ issue, context = 'issues', onDismiss }) {
  const status = AVAILABILITY[issue.availability] || AVAILABILITY.open;
  const analysis = issue.analysis?.difficulty ? issue.analysis : null;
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
        <Link to={`/dashboard/issues/${issue._id}`}>
          {issue.title} <span className="issue-card__number">#{issue.number}</span>
        </Link>
      </h3>

      {issue.recommendation?.reasons?.length ? (
        <ul className="why-list" aria-label="Why this is recommended">
          {issue.recommendation.reasons.map((reason) => (
            <li key={reason}>
              <FiCheck /> {reason}
            </li>
          ))}
        </ul>
      ) : null}

      {analysis ? (
        <div className="issue-card__analysis">
          <p className="issue-card__summary">{analysis.summary}</p>
          <div className="label-row">
            <DifficultyBadge level={analysis.difficulty} />
            {analysis.effort ? (
              <span className="effort-chip" title="AI-estimated effort for someone new to this codebase">
                <FiClock /> {EFFORT_LABELS[analysis.effort]}
              </span>
            ) : null}
            {(analysis.skills ?? []).slice(0, 4).map((skill) => (
              <span key={skill} className="skill-chip">{skill}</span>
            ))}
          </div>
        </div>
      ) : null}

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
        {onDismiss ? (
          <button type="button" className="text-btn dismiss-btn" onClick={onDismiss}>
            <FiX /> Not for me
          </button>
        ) : null}
        <a href={issue.url} target="_blank" rel="noreferrer" className="link-chip issue-card__open" onClick={logOpen}>
          Open on GitHub <FiExternalLink />
        </a>
      </div>
    </article>
  );
}

export default IssueCard;
