import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FiCheck, FiRefreshCw, FiX } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { timeAgo } from '../lib/format';

const JOB_LABELS = {
  'sync-repos': 'GitHub repository sync',
  'sync-issues': 'GitHub issue sync',
  'analyze-issues': 'AI issue analysis',
  'check-roadmaps': 'Roadmap progress check',
};

const usd = (value) => `$${(value ?? 0).toFixed(4)}`;
const seconds = (ms) => (ms == null ? '—' : `${Math.round(ms / 1000)}s`);

function ConfigFlag({ on, label }) {
  return (
    <span className={`config-flag ${on ? 'config-flag--on' : ''}`}>
      {on ? <FiCheck /> : <FiX />} {label}
    </span>
  );
}

function AdminPage() {
  const { user } = useAuth();
  const status = useQuery({
    queryKey: ['admin', 'status'],
    queryFn: ({ signal }) => api.get('/admin/status', { signal }).then((res) => res.data),
    enabled: Boolean(user?.isAdmin),
    refetchInterval: 60 * 1000,
  });

  if (!user?.isAdmin) return <Navigate to="/dashboard/home" replace />;
  if (status.isPending) return <div className="loading-state">Loading status...</div>;
  if (status.isError) return <div className="empty-state">{getErrorMessage(status.error, 'Could not load status.')}</div>;

  const { config, jobs, ai, data, users, interactionsLast7d } = status.data;
  const usageByDay = Object.values(
    ai.usage.reduce((days, row) => {
      const day = days[row.day] || { day: row.day, requests: 0, costUsd: 0 };
      day.requests += row.requests;
      day.costUsd += row.costUsd;
      days[row.day] = day;
      return days;
    }, {})
  );

  return (
    <div className="dashboard-stack admin-page">
      <section className="glass-card admin-card">
        <div className="admin-card__head">
          <h3>Configuration</h3>
          <button type="button" className="secondary-btn" onClick={() => status.refetch()} disabled={status.isFetching}>
            <FiRefreshCw /> Refresh
          </button>
        </div>
        <div className="label-row">
          <ConfigFlag on={config.githubSync} label="GitHub sync (GITHUB_TOKEN)" />
          <ConfigFlag on={config.githubLogin} label="GitHub sign-in (OAuth App)" />
          <ConfigFlag on={config.analysis} label={`AI analysis (${config.analysisModel})`} />
        </div>
      </section>

      <section className="glass-card admin-card">
        <h3>Background jobs</h3>
        <table className="admin-table">
          <thead>
            <tr><th>Job</th><th>Last success</th><th>Duration</th><th>Failures (7d)</th><th>Recent runs</th></tr>
          </thead>
          <tbody>
            {jobs.map((job) => (
              <tr key={job.name}>
                <td>{JOB_LABELS[job.name] ?? job.name}</td>
                <td>{job.lastSuccess ? timeAgo(job.lastSuccess.finishedAt || job.lastSuccess.startedAt) : 'never'}</td>
                <td>{seconds(job.lastSuccess?.durationMs)}</td>
                <td className={job.failuresLast7d ? 'bad' : ''}>{job.failuresLast7d}</td>
                <td>
                  <span className="run-dots">
                    {job.recent.map((run) => (
                      <i key={run._id} className={`run-dot run-dot--${run.status}`} title={`${run.status} ${timeAgo(run.startedAt)}${run.error ? `: ${run.error}` : ''}`} />
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="glass-card admin-card">
        <h3>AI spend</h3>
        <p>
          Today: <strong>{usd(ai.spentTodayUsd)}</strong> of {usd(config.dailyBudgetUsd)} daily budget
        </p>
        {usageByDay.length ? (
          <table className="admin-table">
            <thead><tr><th>Day (UTC)</th><th>Requests</th><th>Cost</th></tr></thead>
            <tbody>
              {usageByDay.map((row) => (
                <tr key={row.day}><td>{row.day}</td><td>{row.requests}</td><td>{usd(row.costUsd)}</td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No AI usage in the last 14 days.</p>}
        {ai.batches.length ? (
          <>
            <h4>Recent batches</h4>
            <table className="admin-table">
              <thead><tr><th>Submitted</th><th>Issues</th><th>Status</th><th>Analyzed</th><th>Cost</th></tr></thead>
              <tbody>
                {ai.batches.map((batch) => (
                  <tr key={batch._id}>
                    <td>{timeAgo(batch.submittedAt)}</td>
                    <td>{batch.requestCount}</td>
                    <td className={batch.status === 'failed' ? 'bad' : ''}>{batch.status}</td>
                    <td>{batch.stats?.succeeded ?? '—'}</td>
                    <td>{batch.stats ? usd(batch.stats.costUsd) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </section>

      <section className="glass-card admin-card admin-grid">
        <div>
          <h3>Data</h3>
          <ul className="plain-list">
            <li><strong>{data.projects}</strong> projects</li>
            {data.issueAvailability.map((row) => (
              <li key={row.availability}><strong>{row.count}</strong> open issues: {row.availability}</li>
            ))}
            <li><strong>{data.analyzedIssues}</strong> analyzed by AI</li>
          </ul>
        </div>
        <div>
          <h3>Users</h3>
          <ul className="plain-list">
            <li><strong>{users.total}</strong> accounts</li>
            <li><strong>{users.onboarded}</strong> completed onboarding</li>
            <li><strong>{users.withGitHub}</strong> connected GitHub</li>
            {interactionsLast7d.map((row) => (
              <li key={row.action}><strong>{row.count}</strong> {row.action} actions (7 days)</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Issue farms</h3>
          {data.issueFarms.length ? (
            <ul className="plain-list">
              {data.issueFarms.map((farm) => (
                <li key={farm._id}>{farm.fullName} <span className="muted">({Math.round((farm.templatedShare ?? 0) * 100)}% templated)</span></li>
              ))}
            </ul>
          ) : <p className="muted">None detected.</p>}
        </div>
      </section>
    </div>
  );
}

export default AdminPage;
