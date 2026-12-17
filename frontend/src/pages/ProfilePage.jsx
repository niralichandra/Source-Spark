import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FiGithub, FiRefreshCw, FiStar } from 'react-icons/fi';
import api, { getErrorMessage, githubSignInUrl } from '../api';
import { useAuth } from '../context/AuthContext';
import ProfileForm from '../components/ProfileForm';
import ContributionHeatmap from '../components/ContributionHeatmap';
import { useProviders } from '../hooks/queries';
import { compactNumber, timeAgo } from '../lib/format';

const LINK_ERRORS = {
  github_in_use: 'That GitHub account is already connected to another Source Spark account.',
  github_denied: 'GitHub connection was cancelled.',
  github_state: 'The GitHub connection expired. Please try again.',
  github_failed: 'Could not connect to GitHub. Please try again.',
};

function ProfilePage() {
  const { user, setUser } = useAuth();
  const providers = useProviders();
  const [searchParams] = useSearchParams();
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState(
    searchParams.get('linked') ? { type: 'success', text: 'GitHub connected. Your profile was updated from your activity.' } : null
  );
  const linkError = LINK_ERRORS[searchParams.get('error')];

  const detected = user.profile?.detected;

  const save = async (values) => {
    setSaving(true);
    setMessage(null);
    try {
      const { data } = await api.patch('/me/profile', values);
      setUser(data.user);
      setMessage({ type: 'success', text: 'Profile saved.' });
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Could not save your profile') });
    } finally {
      setSaving(false);
    }
  };

  const togglePublic = async (publicProfile) => {
    setMessage(null);
    try {
      const { data } = await api.patch('/me/settings', { publicProfile });
      setUser(data.user);
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Could not update the setting') });
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    setMessage(null);
    try {
      const { data } = await api.post('/me/profile/refresh');
      setUser(data.user);
      setMessage({ type: 'success', text: 'Refreshed from GitHub.' });
    } catch (err) {
      setMessage({ type: 'error', text: getErrorMessage(err, 'Could not refresh from GitHub') });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="dashboard-stack">
      <section className="glass-card profile-header">
        <img src={user.avatar} alt="" />
        <div>
          <h2>{user.name}</h2>
          <p className="muted">{user.email}</p>
          {user.githubLogin ? (
            <a href={`https://github.com/${user.githubLogin}`} target="_blank" rel="noreferrer" className="link-chip">
              <FiGithub /> {user.githubLogin}
            </a>
          ) : null}
        </div>
        <div className="profile-header__actions">
          {user.githubLogin ? (
            <button type="button" className="secondary-btn" onClick={refresh} disabled={refreshing}>
              <FiRefreshCw /> {refreshing ? 'Refreshing...' : 'Refresh from GitHub'}
            </button>
          ) : providers.data?.github ? (
            <a className="secondary-btn" href={githubSignInUrl({ link: true })}>
              <FiGithub /> Connect GitHub
            </a>
          ) : null}
          {detected?.refreshedAt ? <small className="muted">Updated {timeAgo(detected.refreshedAt)}</small> : null}
        </div>
      </section>

      {linkError ? <div className="error-box" role="alert">{linkError}</div> : null}
      {message ? (
        <div className={message.type === 'error' ? 'error-box' : 'success-box'} role="status">
          {message.text}
        </div>
      ) : null}

      {detected ? (
        <section className="glass-card profile-insights">
          <div>
            <p className="eyebrow">From your GitHub activity</p>
            <div className="insight-stats">
              <span><strong>{detected.publicRepos}</strong> public repos</span>
              <span><strong>{detected.mergedExternalPRs}</strong> merged PRs to other projects</span>
              <span><strong>{compactNumber(detected.ownStars)}</strong> stars on your projects</span>
            </div>
          </div>
          {detected.calendar ? <ContributionHeatmap calendar={detected.calendar} /> : null}
          {detected.languages?.length ? (
            <div className="language-bars">
              {detected.languages.slice(0, 6).map((language) => (
                <div key={language.name} className="language-bar">
                  <span>{language.name}</span>
                  <div><i style={{ width: `${Math.max(4, language.weight * 100)}%` }} /></div>
                  <small>{Math.round(language.weight * 100)}%</small>
                </div>
              ))}
            </div>
          ) : null}
          {detected.contributedRepos?.length ? (
            <div>
              <p className="eyebrow">Projects you&apos;ve contributed to</p>
              <div className="label-row">
                {detected.contributedRepos.map((repo) => (
                  <a key={repo.fullName} className="gh-label" href={`https://github.com/${repo.fullName}`} target="_blank" rel="noreferrer">
                    {repo.fullName} · {repo.prs} PR{repo.prs === 1 ? '' : 's'} · <FiStar /> {compactNumber(repo.stars)}
                  </a>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      {user.githubLogin ? (
        <section className="glass-card profile-edit public-toggle">
          <label className="toggle-row">
            <input type="checkbox" checked={user.publicProfile} onChange={(event) => togglePublic(event.target.checked)} />
            <span>
              Public profile
              <small>
                Share your languages, contributions, heatmap and roadmap progress at a public link. Your email is never shown.
              </small>
            </span>
          </label>
          {user.publicProfile ? (
            <p className="muted">
              Your profile: <Link to={`/u/${user.githubLogin}`}>{`${window.location.origin}/u/${user.githubLogin}`}</Link>
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="glass-card profile-edit">
        <p className="eyebrow">Your preferences</p>
        {/* Keyed on the detected data so a GitHub refresh re-initializes the form. */}
        <ProfileForm
          key={detected?.refreshedAt || 'manual'}
          profile={user.profile}
          onSubmit={save}
          saving={saving}
          submitLabel="Save profile"
        />
      </section>
    </div>
  );
}

export default ProfilePage;
