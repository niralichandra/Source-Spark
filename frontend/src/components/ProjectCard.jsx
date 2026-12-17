import { Link } from 'react-router-dom';
import { FiClock, FiExternalLink, FiGitBranch, FiStar, FiTarget } from 'react-icons/fi';
import { compactNumber, timeAgo } from '../lib/format';
import SaveButton from './SaveButton';
import { recordInteraction } from '../hooks/useSaved';

function ProjectCard({ project, context = 'projects' }) {
  const languages = project.language ?? [];
  const isLive = Boolean(project.githubId);

  return (
    <article className="project-card">
      <div className="project-card__header">
        <div>
          <h3>
            <Link to={`/dashboard/projects/${project._id}`}>{project.name}</Link>
          </h3>
          {project.fullName && project.fullName.split('/')[1] !== project.name ? (
            <p className="project-card__fullname">{project.fullName}</p>
          ) : null}
          <p>{project.description}</p>
        </div>
        <div className="project-card__actions">
          {isLive ? <SaveButton itemType="project" itemId={project._id} label={`project ${project.name}`} /> : null}
          <a
            href={project.repoUrl}
            target="_blank"
            rel="noreferrer"
            className="link-chip"
            onClick={() => isLive && recordInteraction('project', project._id, 'open', context)}
          >
            <FiExternalLink />
            View Repo
          </a>
        </div>
      </div>

      {languages.length > 0 ? (
        <div className="badge-row">
          {languages.map((item) => (
            <span key={item} className="badge badge--soft">
              {item}
            </span>
          ))}
        </div>
      ) : null}

      <div className="project-meta">
        <span title={`${(project.stars ?? 0).toLocaleString()} stars`}><FiStar /> {compactNumber(project.stars)}</span>
        <span title={`${(project.forks ?? 0).toLocaleString()} forks`}><FiGitBranch /> {compactNumber(project.forks)}</span>
        {isLive ? (
          <span title="Last push to the repository"><FiClock /> {timeAgo(project.lastUpdated)}</span>
        ) : null}
      </div>

      <div className="badge-row">
        <span className="badge">Activity: {project.activityLevel}</span>
        <span className="badge badge--violet">Competition: {project.competitionLevel}</span>
      </div>

      {isLive && project.newcomerIssueCount > 0 ? (
        <Link
          to={`/dashboard/issues?repo=${encodeURIComponent(project.fullName)}`}
          className="project-card__issues"
        >
          <FiTarget /> {project.newcomerIssueCount} beginner-friendly issue{project.newcomerIssueCount === 1 ? '' : 's'}
        </Link>
      ) : null}
    </article>
  );
}

export default ProjectCard;
