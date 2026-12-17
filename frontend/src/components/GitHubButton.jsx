import { FiGithub } from 'react-icons/fi';
import { githubSignInUrl } from '../api';
import { useProviders } from '../hooks/queries';

// Rendered only when the server has GitHub sign-in configured.
function GitHubButton({ returnTo, label = 'Continue with GitHub' }) {
  const providers = useProviders();
  if (!providers.data?.github) return null;

  return (
    <>
      <a className="primary-btn github-btn" href={githubSignInUrl({ returnTo })}>
        <FiGithub /> {label}
      </a>
      <div className="auth-divider"><span>or use email</span></div>
    </>
  );
}

export default GitHubButton;
