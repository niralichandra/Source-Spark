import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import GitHubButton from '../components/GitHubButton';

// Shown only when VITE_SHOW_DEMO_LOGIN=true (the demo account is created by `npm run seed`).
const SHOW_DEMO_LOGIN = import.meta.env.VITE_SHOW_DEMO_LOGIN === 'true';
const DEMO_CREDENTIALS = { email: 'demo@sourcespark.dev', password: 'password123' };

// Errors passed back by the GitHub sign-in redirect.
const GITHUB_ERRORS = {
  github_denied: 'GitHub sign-in was cancelled.',
  github_state: 'Your sign-in link expired. Please try again.',
  github_failed: 'Could not sign in with GitHub. Please try again.',
  account_exists:
    'An account with your GitHub email already exists. Sign in with your password, then connect GitHub from your profile.',
  session_expired: 'Your session expired. Sign in, then connect GitHub again from your profile.',
};

function SignInPage() {
  const { login, isAuthenticated } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState(GITHUB_ERRORS[searchParams.get('error')] || '');
  const [loading, setLoading] = useState(false);
  const returnTo = location.state?.from;

  if (isAuthenticated) {
    return <Navigate to={returnTo || '/dashboard/home'} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await api.post('/auth/login', form);
      login(response.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to sign in'));
      setLoading(false);
    }
  };

  return (
    <div className="auth-page auth-page--split">
      <div className="auth-shell glass-card">
        <section className="auth-panel">
          <header className="auth-nav">
            <Link to="/" className="auth-brand auth-brand--dot">Source Spark</Link>
            <div className="auth-nav-links">
              <Link to="/">Home</Link>
              <Link to="/signup">Join</Link>
            </div>
          </header>

          <div className="auth-body">
            <p className="auth-kicker">WELCOME BACK</p>
            <h1>Sign in to your account<span>.</span></h1>
            <p className="auth-subtext">
              New here? <Link to="/signup">Create an account</Link>
            </p>

            {error ? <div className="error-box" role="alert">{error}</div> : null}

            <div className="auth-form auth-form--modern">
              <GitHubButton returnTo={returnTo} />
            </div>

            <form onSubmit={handleSubmit} className="auth-form auth-form--modern">
              <label>
                Email
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </label>

              <div className="auth-cta-row">
                {SHOW_DEMO_LOGIN ? (
                  <button type="button" className="secondary-btn" onClick={() => setForm(DEMO_CREDENTIALS)}>
                    Use demo account
                  </button>
                ) : null}
                <button type="submit" className="primary-btn" disabled={loading}>
                  {loading ? 'Signing in...' : 'Sign In'}
                </button>
              </div>
            </form>
          </div>
        </section>

        <aside className="auth-visual" aria-hidden="true">
          <div className="auth-visual__overlay" />
          <div className="auth-visual__mark">SS</div>
        </aside>
      </div>
    </div>
  );
}

export default SignInPage;
