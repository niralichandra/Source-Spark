import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import GitHubButton from '../components/GitHubButton';

function SignUpPage() {
  const { login, isAuthenticated } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/dashboard/home" replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await api.post('/auth/register', form);
      login(response.data);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to create account'));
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
              <Link to="/signin">Sign In</Link>
            </div>
          </header>

          <div className="auth-body">
            <p className="auth-kicker">START FOR FREE</p>
            <h1>Create new account<span>.</span></h1>
            <p className="auth-subtext">
              Already a member? <Link to="/signin">Log in</Link>
            </p>

            <div className="auth-form auth-form--modern">
              <GitHubButton label="Sign up with GitHub" />
            </div>

            <form onSubmit={handleSubmit} className="auth-form auth-form--modern">
              <label>
                Full Name
                <input
                  type="text"
                  autoComplete="name"
                  placeholder="Your full name"
                  maxLength={80}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </label>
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
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  minLength={8}
                  maxLength={128}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  required
                />
              </label>

              {error ? <div className="error-box" role="alert">{error}</div> : null}

              <div className="auth-cta-row">
                <button type="submit" className="primary-btn" disabled={loading}>
                  {loading ? 'Creating account...' : 'Create account'}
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

export default SignUpPage;
