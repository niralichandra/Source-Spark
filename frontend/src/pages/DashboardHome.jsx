import { FiArrowRight, FiCode, FiDatabase, FiTarget } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProjectCard from '../components/ProjectCard';
import IssueCard from '../components/IssueCard';
import { useRecommendations, useStats, useTopProjects } from '../hooks/queries';
import { useDismissRecommendation } from '../hooks/useDismiss';
import { timeAgo } from '../lib/format';

const formatStat = (query, key) => (query.data ? query.data[key].toLocaleString() : '—');

function DashboardHome() {
  const { user } = useAuth();
  const stats = useStats();
  const recommended = useRecommendations(4);
  const dismiss = useDismissRecommendation('dashboard');
  const topProjects = useTopProjects(6);
  const lastSync = stats.data?.lastSync?.issues;

  return (
    <div className="dashboard-stack">
      <section className="welcome-card glass-card">
        <div>
          <p className="eyebrow">Welcome back</p>
          <h2>Hi {user?.name || 'Contributor'}, let&apos;s find your next contribution.</h2>
          <p>Pick an available beginner issue, or explore projects that fit your stack.</p>
        </div>
        <Link to="/dashboard/for-you" className="primary-btn">
          Your picks <FiArrowRight />
        </Link>
      </section>

      <section className="stat-grid">
        <article className="stat-card"><FiTarget /><strong>{formatStat(stats, 'openIssues')}</strong><span>Available beginner issues</span></article>
        <article className="stat-card"><FiDatabase /><strong>{formatStat(stats, 'projects')}</strong><span>Projects indexed</span></article>
        <article className="stat-card"><FiCode /><strong>{formatStat(stats, 'languages')}</strong><span>Languages</span></article>
      </section>

      {recommended.data?.issues?.length ? (
        <>
          <section className="section-heading compact section-heading--row">
            <div>
              <p>Recommended for you{lastSync ? ` · data synced ${timeAgo(lastSync)}` : ''}</p>
              <h2>Your best matches right now</h2>
            </div>
            <Link to="/dashboard/for-you" className="secondary-btn">
              See all <FiArrowRight />
            </Link>
          </section>
          <section className="issue-list">
            {recommended.data.issues.map((issue) => (
              <IssueCard key={issue._id} issue={issue} context="dashboard" onDismiss={() => dismiss(issue._id)} />
            ))}
          </section>
        </>
      ) : null}

      <section className="section-heading compact">
        <p>Featured Repositories</p>
        <h2>Most-starred projects in the index</h2>
      </section>

      {topProjects.isError ? <div className="empty-state">Could not load projects right now.</div> : null}
      {topProjects.isPending ? <div className="loading-state">Loading projects...</div> : null}

      <section className="project-grid">
        {(topProjects.data ?? []).map((project) => (
          <ProjectCard key={project._id} project={project} />
        ))}
      </section>

      {topProjects.isSuccess && topProjects.data.length === 0 ? (
        <div className="empty-state">
          No projects yet. Run <code>npm run sync</code> to load live data from GitHub, or <code>npm run seed</code> for sample data.
        </div>
      ) : null}
    </div>
  );
}

export default DashboardHome;
