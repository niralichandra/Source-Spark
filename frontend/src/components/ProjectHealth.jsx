import { FiCheck, FiMinus } from 'react-icons/fi';

const formatHours = (hours) => {
  if (hours == null) return null;
  if (hours < 1) return 'under an hour';
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
};

/** A project's newcomer-relevant signals in plain words. */
function ProjectHealth({ project }) {
  const metrics = project?.metrics ?? {};
  const response = formatHours(metrics.medianFirstResponseHours);

  const facts = [
    {
      label: 'Maintainer replies',
      value: response ? `Typically within ${response}` : 'Not enough recent data',
    },
    {
      label: 'First-time contributors',
      value:
        metrics.newcomerPRMergeRate != null
          ? `${Math.round(metrics.newcomerPRMergeRate * 100)}% of recent PRs merged`
          : 'Not enough recent data',
    },
    {
      label: 'Activity',
      value: `${metrics.commitsLast90d ?? 0} commits and ${metrics.mergedPRsLast90d ?? 0} merged PRs in 90 days`,
    },
  ];

  const checks = [
    { label: 'Contributing guide', ok: project?.hasContributingGuide },
    { label: 'Code of conduct', ok: project?.hasCodeOfConduct },
    { label: project?.license ? `License: ${project.license}` : 'License', ok: Boolean(project?.license) },
  ];

  return (
    <div className="health-panel">
      <dl className="health-facts">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
      <ul className="health-checks">
        {checks.map((check) => (
          <li key={check.label} className={check.ok ? 'ok' : ''}>
            {check.ok ? <FiCheck /> : <FiMinus />} {check.label}
          </li>
        ))}
      </ul>
      <div className="badge-row">
        <span className="badge">Activity: {project?.activityLevel ?? '—'}</span>
        <span className="badge badge--violet">Competition: {project?.competitionLevel ?? '—'}</span>
      </div>
    </div>
  );
}

export default ProjectHealth;
