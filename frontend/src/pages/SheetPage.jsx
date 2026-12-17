import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiCheck, FiExternalLink, FiSearch } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';

// Progress is saved to the account. Older versions kept it in this browser under this key:
// it is merged into the account once, then removed.
const LEGACY_STORAGE_KEY = 'sheet-progress-v2';

const modules = [
  {
    id: 'why-open-source',
    title: 'Why contribute to open source (and how it works)',
    resource: { label: 'Open Source Guides', url: 'https://opensource.guide/how-to-contribute/' },
  },
  {
    id: 'git-basics',
    title: 'Learn Git fundamentals',
    resource: { label: 'Pro Git book', url: 'https://git-scm.com/book/en/v2' },
  },
  {
    id: 'github-flow',
    title: 'Understand the GitHub flow',
    resource: { label: 'GitHub Docs', url: 'https://docs.github.com/en/get-started/using-github/github-flow' },
  },
  {
    id: 'practice-pr',
    title: 'Practice: make a first pull request in a sandbox repo',
    resource: { label: 'first-contributions', url: 'https://github.com/firstcontributions/first-contributions' },
  },
  {
    id: 'find-project',
    title: 'Pick a project that matches your stack',
    resource: { label: 'Source Spark projects', to: '/dashboard/projects' },
  },
  {
    id: 'contributing-guidelines',
    title: 'Read the README, CONTRIBUTING guide and code of conduct',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/setting-guidelines-for-repository-contributors',
    },
  },
  {
    id: 'fork-clone',
    title: 'Fork, clone and run the project locally',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/fork-a-repo',
    },
  },
  {
    id: 'find-issue',
    title: 'Find a beginner-friendly issue and ask to work on it',
    resource: { label: 'Good First Issue', url: 'https://goodfirstissue.dev/' },
  },
  {
    id: 'branches',
    title: 'Work on a branch',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-branches',
    },
  },
  {
    id: 'commit-messages',
    title: 'Write clear commit messages',
    resource: { label: 'Conventional Commits', url: 'https://www.conventionalcommits.org/en/v1.0.0/' },
  },
  {
    id: 'open-pr',
    title: 'Open your pull request',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request',
    },
  },
  {
    id: 'code-review',
    title: 'Respond to code review and iterate',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/about-pull-request-reviews',
    },
  },
  {
    id: 'sync-fork',
    title: 'Keep your fork in sync with upstream',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/syncing-a-fork',
    },
  },
  {
    id: 'report-issues',
    title: 'Report bugs and write good issues',
    resource: {
      label: 'GitHub Docs',
      url: 'https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue',
    },
  },
  {
    id: 'licenses',
    title: 'Understand open source licenses',
    resource: { label: 'Choose a License', url: 'https://choosealicense.com/' },
  },
  {
    id: 'programs',
    title: 'Apply to a mentorship program (GSoC, Outreachy, LFX...)',
    resource: { label: 'OSS Programs', to: '/dashboard/oss-programs' },
  },
];

/** Module ids completed in the old browser-only version, if any. */
const readLegacyProgress = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || '{}');
    return Object.keys(saved).filter((id) => saved[id] && modules.some((module) => module.id === id));
  } catch {
    return [];
  }
};

const clearLegacyProgress = () => {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
};

function ResourceLink({ resource }) {
  if (resource.to) {
    return (
      <Link to={resource.to} className="sheet-action-link">
        {resource.label}
      </Link>
    );
  }

  return (
    <a href={resource.url} target="_blank" rel="noreferrer" className="sheet-action-link">
      {resource.label} <FiExternalLink />
    </a>
  );
}

function SheetPage() {
  const { user, setUser } = useAuth();
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const completed = useMemo(() => new Set(user?.roadmapProgress ?? []), [user]);

  const saveProgress = (next) => {
    const previous = user;
    // Optimistic: tick immediately, roll back if saving fails.
    setUser({ ...user, roadmapProgress: next });
    setError('');
    return api
      .put('/me/roadmap', { completed: next })
      .then(({ data }) => setUser(data.user))
      .catch((err) => {
        setUser(previous);
        setError(getErrorMessage(err, 'Could not save your progress'));
      });
  };

  // One-time move of progress from the old browser-only storage into the account.
  useEffect(() => {
    const legacy = readLegacyProgress();
    if (legacy.length === 0) return;
    const merged = [...new Set([...(user?.roadmapProgress ?? []), ...legacy])];
    api
      .put('/me/roadmap', { completed: merged })
      .then(({ data }) => {
        setUser(data.user);
        clearLegacyProgress();
      })
      .catch(() => {
        // Keep the local copy and try again next visit.
      });
    // Runs once on mount by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleModules = useMemo(() => {
    const text = search.trim().toLowerCase();
    return modules
      .map((module, index) => ({ ...module, number: index + 1 }))
      .filter((module) => module.title.toLowerCase().includes(text));
  }, [search]);

  // Progress always reflects the whole roadmap, not just the modules matching the search.
  const completedCount = modules.filter((module) => completed.has(module.id)).length;
  const completionPercentage = Math.round((completedCount / modules.length) * 100);

  const toggleDone = (id) => {
    const next = completed.has(id) ? [...completed].filter((item) => item !== id) : [...completed, id];
    saveProgress(next);
  };

  return (
    <div className="sheet-page glass-card">
      <div className="sheet-hero">
        <div>
          <p className="sheet-hero__kicker">Contributor Roadmap</p>
          <h2>From zero to your first merged PR</h2>
          <p>Work through each module, read the linked guide, and tick it off when you are done.</p>
        </div>
        <div className="sheet-progress">
          <div>
            <p>Total Progress</p>
            <strong>{completedCount} / {modules.length}</strong>
          </div>
          <div
            className="progress-ring"
            role="img"
            aria-label={`${completionPercentage}% completed`}
            style={{ '--ring-value': `${completionPercentage}%` }}
          >
            <span>{completionPercentage}%</span>
          </div>
        </div>
      </div>

      {error ? <div className="error-box" role="alert">{error}</div> : null}

      <div className="sheet-toolbar">
        <label className="search-field search-field--wide sheet-search">
          <FiSearch />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search modules"
            aria-label="Search modules"
          />
        </label>
      </div>

      <div className="table-wrap">
        <table className="oss-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Module</th>
              <th>Resource</th>
              <th>Done?</th>
            </tr>
          </thead>
          <tbody>
            {visibleModules.map((module) => (
              <tr key={module.id} className={completed.has(module.id) ? 'is-done' : ''}>
                <td>{module.number}</td>
                <td>{module.title}</td>
                <td>
                  <ResourceLink resource={module.resource} />
                </td>
                <td>
                  <button
                    type="button"
                    className={`done-toggle ${completed.has(module.id) ? 'done-toggle--active' : ''}`}
                    onClick={() => toggleDone(module.id)}
                    aria-pressed={Boolean(completed.has(module.id))}
                    aria-label={`Mark "${module.title}" as done`}
                  >
                    {completed.has(module.id) ? <FiCheck /> : null}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visibleModules.length === 0 ? <div className="empty-state">No modules match your search.</div> : null}
      </div>
    </div>
  );
}

export default SheetPage;
