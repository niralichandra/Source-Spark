import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { FiGithub } from 'react-icons/fi';
import api, { getErrorMessage, githubSignInUrl } from '../api';
import { useAuth } from '../context/AuthContext';
import ProfileForm from '../components/ProfileForm';
import { useProviders } from '../hooks/queries';

function OnboardingPage() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const providers = useProviders();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Captured on arrival: only users who were already onboarded are sent away. Finishing onboarding
  // here must not trigger this redirect, or it would race the navigation to the issues page.
  const [alreadyOnboarded] = useState(user.onboarded);

  if (alreadyOnboarded) return <Navigate to="/dashboard/home" replace />;

  const save = async (values) => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch('/me/profile', values);
      setUser(data.user);
      navigate('/dashboard/issues', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, 'Could not save your profile'));
      setSaving(false);
    }
  };

  const skip = () => save({});
  const detected = user.profile?.detected;

  return (
    <div className="onboarding-page">
      <div className="onboarding-card glass-card">
        <p className="eyebrow">Welcome, {user.name.split(' ')[0]}</p>
        <h1>Let&apos;s tailor Source Spark to you</h1>
        <p className="muted">
          {detected
            ? `We looked at your public GitHub activity (${detected.publicRepos} repositories, ${detected.mergedExternalPRs} merged pull requests to other projects) and pre-filled what we could. Adjust anything that doesn't fit.`
            : 'Tell us a bit about yourself so we can suggest issues that fit. You can change this any time on your profile.'}
        </p>

        {!user.githubLogin && providers.data?.github ? (
          <a className="secondary-btn github-btn" href={githubSignInUrl({ link: true })}>
            <FiGithub /> Connect GitHub to pre-fill this automatically
          </a>
        ) : null}

        {error ? <div className="error-box" role="alert">{error}</div> : null}

        <ProfileForm profile={user.profile} onSubmit={save} saving={saving} submitLabel="Save and find issues">
          <button type="button" className="text-btn" onClick={skip} disabled={saving}>
            Skip for now
          </button>
        </ProfileForm>
      </div>
    </div>
  );
}

export default OnboardingPage;
