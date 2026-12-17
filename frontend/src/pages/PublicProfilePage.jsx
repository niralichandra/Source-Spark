import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FiGitPullRequest, FiGithub, FiStar } from 'react-icons/fi';
import api from '../api';
import ContributionHeatmap from '../components/ContributionHeatmap';
import { compactNumber } from '../lib/format';

function PublicProfilePage() {
  const { login } = useParams();
  const query = useQuery({
    queryKey: ['public-profile', login.toLowerCase()],
    queryFn: ({ signal }) => api.get(`/u/${encodeURIComponent(login)}`, { signal }).then((res) => res.data.profile),
    retry: false,
  });

  if (query.isPending) {
    return <div className="public-page"><div className="loading-state">Loading profile...</div></div>;
  }

  if (query.isError) {
    return (
      <div className="public-page">
        <div className="glass-card public-card empty-state">
          <h2>Profile not found</h2>
          <p>This profile doesn&apos;t exist or isn&apos;t public.</p>
          <Link to="/" className="primary-btn">Discover Source Spark</Link>
        </div>
      </div>
    );
  }

  const profile = query.data;
  const { detected, roadmap } = profile;
  const memberSince = new Date(profile.memberSince).toLocaleDateString('en', { month: 'long', year: 'numeric' });

  return (
    <div className="public-page">
      <header className="public-nav">
        <Link to="/" className="auth-brand auth-brand--dot">Source Spark</Link>
        <Link to="/signup" className="secondary-btn">Find your own first issue</Link>
      </header>

      <section className="glass-card public-card public-hero">
        {profile.avatar ? <img src={profile.avatar} alt="" /> : null}
        <div>
          <h1>{profile.name}</h1>
          <a href={`https://github.com/${profile.githubLogin}`} target="_blank" rel="noreferrer" className="link-chip">
            <FiGithub /> {profile.githubLogin}
          </a>
          <p className="muted">Open-source contributor on Source Spark since {memberSince}</p>
        </div>
      </section>

      <section className="public-stats">
        <div className="glass-card"><strong>{detected.mergedExternalPRs}</strong><span>merged PRs to other projects</span></div>
        <div className="glass-card"><strong>{detected.contributedRepos.length}</strong><span>projects contributed to</span></div>
        <div className="glass-card"><strong>{detected.publicRepos}</strong><span>public repositories</span></div>
      </section>

      {detected.calendar ? (
        <section className="glass-card public-card">
          <h2>Contributions</h2>
          <ContributionHeatmap calendar={detected.calendar} />
        </section>
      ) : null}

      <div className="public-columns">
        {detected.languages.length ? (
          <section className="glass-card public-card">
            <h2>Languages</h2>
            <div className="language-bars">
              {detected.languages.slice(0, 6).map((language) => (
                <div key={language.name} className="language-bar">
                  <span>{language.name}</span>
                  <div><i style={{ width: `${Math.max(4, language.weight * 100)}%` }} /></div>
                  <small>{Math.round(language.weight * 100)}%</small>
                </div>
              ))}
            </div>
            {detected.techStack.length ? (
              <div className="label-row">
                {detected.techStack.map((name) => <span key={name} className="skill-chip">{name}</span>)}
              </div>
            ) : null}
          </section>
        ) : null}

        {roadmap ? (
          <section className="glass-card public-card">
            <h2>Current goal</h2>
            <p><strong>{roadmap.title}</strong></p>
            <div className="progress-bar progress-bar--wide" role="img" aria-label={`${roadmap.done} of ${roadmap.total} steps done`}>
              <i style={{ width: `${roadmap.total ? Math.round((roadmap.done / roadmap.total) * 100) : 0}%` }} />
            </div>
            <p className="muted">{roadmap.done} of {roadmap.total} steps done</p>
            {roadmap.mergedViaRoadmap.length ? (
              <ul className="plain-list">
                {roadmap.mergedViaRoadmap.map((item) => (
                  <li key={item.pullRequestUrl}>
                    <a href={item.pullRequestUrl} target="_blank" rel="noreferrer">
                      <FiGitPullRequest /> {item.title}
                    </a>{' '}
                    <span className="muted">in {item.repo}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ) : null}
      </div>

      {detected.contributedRepos.length ? (
        <section className="glass-card public-card">
          <h2>Contributed to</h2>
          <div className="label-row">
            {detected.contributedRepos.map((repo) => (
              <a key={repo.fullName} className="gh-label" href={`https://github.com/${repo.fullName}`} target="_blank" rel="noreferrer">
                {repo.fullName} · {repo.prs} PR{repo.prs === 1 ? '' : 's'} · <FiStar /> {compactNumber(repo.stars)}
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export default PublicProfilePage;
