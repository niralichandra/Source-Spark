import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FiArrowLeft, FiExternalLink, FiGitBranch, FiStar } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import IssueCard from '../components/IssueCard';
import ProjectHealth from '../components/ProjectHealth';
import SaveButton from '../components/SaveButton';
import { recordInteraction } from '../hooks/useSaved';
import { compactNumber, timeAgo } from '../lib/format';

function ProjectDetailPage() {
  const { id } = useParams();
  const projectQuery = useQuery({
    queryKey: ['projects', 'detail', id],
    queryFn: ({ signal }) => api.get(`/projects/${id}`, { signal }).then((res) => res.data.project),
  });
  const project = projectQuery.data;

  const issuesQuery = useQuery({
    queryKey: ['issues', 'list', { repo: project?.fullName, detail: true }],
    queryFn: ({ signal }) =>
      api.get('/issues', { params: { repo: project.fullName, limit: 10 }, signal }).then((res) => res.data),
    enabled: Boolean(project?.fullName),
  });

  if (projectQuery.isPending) return <div className="loading-state">Loading project...</div>;
  if (projectQuery.isError) {
    return (
      <div className="empty-state">
        <p>{getErrorMessage(projectQuery.error, 'Could not load this project.')}</p>
        <Link to="/dashboard/projects" className="secondary-btn">Back to projects</Link>
      </div>
    );
  }

  const isLive = Boolean(project.githubId);
  const issues = issuesQuery.data?.issues ?? [];

  return (
    <div className="detail-layout">
      <div className="detail-main">
        <Link to="/dashboard/projects" className="text-btn back-link">
          <FiArrowLeft /> All projects
        </Link>

        <article className="glass-card detail-card">
          <div className="detail-card__top">
            <div>
              <p className="eyebrow">{project.fullName || 'Sample project'}</p>
              <h2>{project.name}</h2>
            </div>
            {isLive ? <SaveButton itemType="project" itemId={project._id} label={`project ${project.name}`} /> : null}
          </div>

          <p>{project.description}</p>

          <div className="project-meta">
            <span><FiStar /> {compactNumber(project.stars)} stars</span>
            <span><FiGitBranch /> {compactNumber(project.forks)} forks</span>
            {isLive ? <span>Last push {timeAgo(project.lastUpdated)}</span> : null}
          </div>

          {[...(project.language ?? []), ...(project.techStack ?? [])].length ? (
            <div className="label-row">
              {(project.language ?? []).map((name) => <span key={`l-${name}`} className="badge badge--soft">{name}</span>)}
              {(project.techStack ?? []).map((name) => <span key={`t-${name}`} className="skill-chip">{name}</span>)}
            </div>
          ) : null}

          {project.issueFarm ? (
            <div className="availability-note availability-note--stale">
              <strong>Mostly templated issues</strong>
              <span>Most of this project&apos;s beginner issues look mass-produced, so they are hidden from general lists.</span>
            </div>
          ) : null}

          <div className="detail-actions">
            <a
              href={project.repoUrl}
              target="_blank"
              rel="noreferrer"
              className="primary-btn"
              onClick={() => isLive && recordInteraction('project', project._id, 'open', 'project-detail')}
            >
              View on GitHub <FiExternalLink />
            </a>
            {project.homepage ? (
              <a href={project.homepage} target="_blank" rel="noreferrer" className="secondary-btn">
                Website <FiExternalLink />
              </a>
            ) : null}
          </div>
        </article>

        <section className="detail-related">
          <h3>Available beginner issues</h3>
          {issuesQuery.isPending && project.fullName ? <div className="loading-state">Loading issues...</div> : null}
          {issues.map((issue) => <IssueCard key={issue._id} issue={issue} context="project-detail" />)}
          {issuesQuery.isSuccess && issues.length === 0 ? (
            <div className="empty-state">No available beginner issues right now.</div>
          ) : null}
          {project.fullName && issues.length ? (
            <Link to={`/dashboard/issues?repo=${encodeURIComponent(project.fullName)}`} className="secondary-btn">
              See all issues from this project
            </Link>
          ) : null}
        </section>
      </div>

      {isLive ? (
        <aside className="detail-side">
          <section className="glass-card detail-card">
            <h3>Is it newcomer-friendly?</h3>
            <ProjectHealth project={project} />
          </section>
        </aside>
      ) : null}
    </div>
  );
}

export default ProjectDetailPage;
