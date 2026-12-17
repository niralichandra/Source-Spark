import { FiArrowRight, FiCode, FiDatabase, FiLayers } from 'react-icons/fi';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ProjectCard from '../components/ProjectCard';
import { useStats, useTopProjects } from '../hooks/queries';

const formatStat = (query, key) => (query.data ? query.data[key].toLocaleString() : '—');

function DashboardHome() {
  const { user } = useAuth();
  const stats = useStats();
  const topProjects = useTopProjects(6);

  return (
    <div className="dashboard-stack">
      <section className="welcome-card glass-card">
        <div>
          <p className="eyebrow">Welcome back</p>
          <h2>Hi {user?.name || 'Contributor'}, let&apos;s find your next repository.</h2>
          <p>Browse active projects, compare difficulty, and move faster from idea to pull request.</p>
        </div>
        <Link to="/dashboard/projects" className="primary-btn">
          Explore Projects <FiArrowRight />
        </Link>
      </section>

      <section className="stat-grid">
        <article className="stat-card"><FiDatabase /><strong>{formatStat(stats, 'projects')}</strong><span>Projects indexed</span></article>
        <article className="stat-card"><FiCode /><strong>{formatStat(stats, 'languages')}</strong><span>Languages</span></article>
        <article className="stat-card"><FiLayers /><strong>{formatStat(stats, 'techStacks')}</strong><span>Tech stacks</span></article>
      </section>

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
          No projects yet. Run <code>npm run seed</code> in the backend to load sample data.
        </div>
      ) : null}
    </div>
  );
}

export default DashboardHome;
