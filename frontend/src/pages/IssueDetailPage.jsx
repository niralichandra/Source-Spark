import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FiArrowLeft, FiExternalLink } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import IssueCard from '../components/IssueCard';
import ProjectHealth from '../components/ProjectHealth';
import SaveButton from '../components/SaveButton';
import { recordInteraction } from '../hooks/useSaved';
import { timeAgo } from '../lib/format';

const AVAILABILITY_TEXT = {
  open: {
    title: 'Available',
    text: 'Nobody is assigned, no one has asked to take it recently, and no open pull request is fixing it.',
  },
  in_progress: {
    title: 'Someone is already on it',
    text: 'An open pull request will close this issue. Pick another one, or offer help on that PR.',
  },
  stale: {
    title: 'Possibly outdated',
    text: 'No activity for more than six months. Ask the maintainers whether it is still wanted before starting.',
  },
};

const availabilityExplanation = (issue) => {
  if (issue.availability === 'claimed') {
    return {
      title: 'Claimed',
      text: issue.claimDetected
        ? 'Someone asked to work on this in the last 30 days. Check the latest comments before starting.'
        : 'This issue is assigned to someone.',
    };
  }
  return AVAILABILITY_TEXT[issue.availability] ?? AVAILABILITY_TEXT.open;
};

function IssueDetailPage() {
  const { id } = useParams();
  const detail = useQuery({
    queryKey: ['issues', 'detail', id],
    queryFn: ({ signal }) => api.get(`/issues/${id}`, { signal }).then((res) => res.data),
  });

  if (detail.isPending) return <div className="loading-state">Loading issue...</div>;
  if (detail.isError) {
    return (
      <div className="empty-state">
        <p>{getErrorMessage(detail.error, 'Could not load this issue.')}</p>
        <Link to="/dashboard/issues" className="secondary-btn">Back to issues</Link>
      </div>
    );
  }

  const { issue, project, related } = detail.data;
  const status = availabilityExplanation(issue);
  const analysis = issue.analysis?.difficulty ? issue.analysis : null;

  return (
    <div className="detail-layout">
      <div className="detail-main">
        <Link to="/dashboard/issues" className="text-btn back-link">
          <FiArrowLeft /> All issues
        </Link>

        <article className="glass-card detail-card">
          <div className="detail-card__top">
            <div>
              <p className="eyebrow">
                {project ? <Link to={`/dashboard/projects/${project._id}`}>{issue.repo.fullName}</Link> : issue.repo.fullName} ·
                #{issue.number} · active {timeAgo(issue.lastActivityAt)}
              </p>
              <h2>{issue.title}</h2>
            </div>
            <SaveButton itemType="issue" itemId={issue._id} label={`issue "${issue.title}"`} />
          </div>

          <div className={`availability-note availability-note--${issue.availability}`}>
            <strong>{status.title}</strong>
            <span>{status.text}</span>
          </div>

          {analysis ? (
            <section className="detail-section">
              <h3>AI assessment</h3>
              <p>{analysis.summary}</p>
              <dl className="analysis-facts">
                <div><dt>Difficulty</dt><dd>{analysis.difficulty} / 5</dd></div>
                <div><dt>Type</dt><dd>{analysis.type}</dd></div>
                <div><dt>Effort</dt><dd>{analysis.effort}</dd></div>
                <div><dt>Beginner-friendly</dt><dd>{analysis.beginnerFriendly ? 'Yes' : 'Not really'}</dd></div>
                <div><dt>Clear enough to start</dt><dd>{analysis.actionable ? 'Yes' : 'Ask maintainers first'}</dd></div>
              </dl>
              {analysis.skills?.length ? (
                <div className="label-row">
                  {analysis.skills.map((skill) => <span key={skill} className="skill-chip">{skill}</span>)}
                </div>
              ) : null}
              <small className="muted">Estimated by AI from the issue text. It can be wrong: read the issue yourself too.</small>
            </section>
          ) : null}

          <section className="detail-section">
            <h3>Description</h3>
            <p className="issue-body">{issue.bodyExcerpt || 'No description provided.'}</p>
            {issue.labels?.length ? (
              <div className="label-row">
                {issue.labels.map((label) => <span key={label.name} className="gh-label">{label.name}</span>)}
              </div>
            ) : null}
          </section>

          <a
            href={issue.url}
            target="_blank"
            rel="noreferrer"
            className="primary-btn detail-cta"
            onClick={() => recordInteraction('issue', issue._id, 'open', 'issue-detail')}
          >
            Open on GitHub <FiExternalLink />
          </a>
        </article>
      </div>

      <aside className="detail-side">
        {project ? (
          <section className="glass-card detail-card">
            <h3>Project health</h3>
            <ProjectHealth project={project} />
            <Link to={`/dashboard/projects/${project._id}`} className="secondary-btn full-width">
              View project
            </Link>
          </section>
        ) : null}

        {related?.length ? (
          <section className="detail-related">
            <h3>More issues from this project</h3>
            {related.map((item) => <IssueCard key={item._id} issue={item} context="issue-detail" />)}
          </section>
        ) : null}
      </aside>
    </div>
  );
}

export default IssueDetailPage;
