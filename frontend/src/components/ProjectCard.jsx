import { FiExternalLink, FiGitBranch, FiStar } from 'react-icons/fi';

function ProjectCard({ project }) {
  const languages = project.language ?? [];

  return (
    <article className="project-card">
      <div className="project-card__header">
        <div>
          <h3>{project.name}</h3>
          <p>{project.description}</p>
        </div>
        <a href={project.repoUrl} target="_blank" rel="noreferrer" className="link-chip">
          <FiExternalLink />
          View Repo
        </a>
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
        <span title="Stars"><FiStar /> {(project.stars ?? 0).toLocaleString()}</span>
        <span title="Forks"><FiGitBranch /> {(project.forks ?? 0).toLocaleString()}</span>
      </div>

      <div className="badge-row">
        <span className="badge">Activity: {project.activityLevel}</span>
        <span className="badge badge--violet">Competition: {project.competitionLevel}</span>
      </div>
    </article>
  );
}

export default ProjectCard;
