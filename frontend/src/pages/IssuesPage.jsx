import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { FiFilter, FiRefreshCw, FiSearch, FiX } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import IssueCard from '../components/IssueCard';
import useDebouncedValue from '../hooks/useDebouncedValue';
import { useStats } from '../hooks/queries';
import { useAuth } from '../context/AuthContext';
import { timeAgo } from '../lib/format';

const PAGE_SIZE = 20;

const CATEGORY_LABELS = {
  'good-first-issue': 'Good first issue',
  'help-wanted': 'Help wanted',
  documentation: 'Documentation',
  bug: 'Bug',
  enhancement: 'Enhancement',
};

const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently active' },
  { value: 'newest', label: 'Newest' },
  { value: 'least_discussed', label: 'Least discussed' },
  { value: 'stars', label: 'Most popular repos' },
  { value: 'easiest', label: 'Easiest first' },
];

// AI difficulty bands (1-5 scale) shown as three simple choices.
const DIFFICULTY_BANDS = [
  { value: 'easy', label: 'Easy', levels: [1, 2] },
  { value: 'medium', label: 'Medium', levels: [3] },
  { value: 'hard', label: 'Hard', levels: [4, 5] },
];

// Sensible starting point from the profile's experience level (advanced users see everything).
const DEFAULT_BANDS = { beginner: ['easy'], intermediate: ['easy', 'medium'], advanced: [] };

const toggle = (values, value) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

function IssuesPage() {
  // ?repo=owner/name comes from the "beginner-friendly issues" link on a project card.
  const [searchParams, setSearchParams] = useSearchParams();
  const repo = searchParams.get('repo') || '';
  const clearRepo = () => setSearchParams({}, { replace: true });

  // Start from the languages in the user's profile; one click shows everything.
  const { user } = useAuth();
  const myLanguages = user?.profile?.languages ?? [];
  const sameSet = (a, b) => a.length === b.length && a.every((item) => b.includes(item));

  const [search, setSearch] = useState('');
  const [languages, setLanguages] = useState(myLanguages);
  const [categories, setCategories] = useState([]);
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [sort, setSort] = useState('updated');
  const [showAllLanguages, setShowAllLanguages] = useState(false);
  const myBands = DEFAULT_BANDS[user?.profile?.experience] ?? [];
  const [bands, setBands] = useState(myBands);
  const [hideTemplated, setHideTemplated] = useState(true);

  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const stats = useStats();
  const meta = useQuery({
    queryKey: ['issues', 'meta'],
    queryFn: ({ signal }) => api.get('/issues/meta', { signal }).then((res) => res.data),
    staleTime: 5 * 60 * 1000,
  });

  // Difficulty filters only make sense once issues have been analyzed.
  const analysisAvailable = (meta.data?.analyzed ?? 0) > 0;
  const difficultyLevels = analysisAvailable
    ? DIFFICULTY_BANDS.filter((band) => bands.includes(band.value)).flatMap((band) => band.levels)
    : [];
  const difficultyParam = difficultyLevels.join(',');

  const filters = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      language: languages.join(',') || undefined,
      category: categories.join(',') || undefined,
      availability: onlyAvailable ? 'open' : 'all',
      repo: repo || undefined,
      difficulty: difficultyParam || undefined,
      hideTemplated: hideTemplated ? undefined : 'false',
      // A few repos mass-produce beginner issues; cap them so results stay varied (ignored for a single repo).
      maxPerRepo: 3,
      sort: sort === 'easiest' && !analysisAvailable ? 'updated' : sort,
    }),
    [debouncedSearch, languages, categories, onlyAvailable, repo, sort, difficultyParam, hideTemplated, analysisAvailable]
  );

  const issuesQuery = useInfiniteQuery({
    queryKey: ['issues', 'list', filters],
    queryFn: ({ pageParam, signal }) =>
      api.get('/issues', { params: { ...filters, page: pageParam, limit: PAGE_SIZE }, signal }).then((res) => res.data),
    initialPageParam: 1,
    getNextPageParam: ({ pagination }) =>
      pagination.page < pagination.totalPages ? pagination.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

  const issues = issuesQuery.data?.pages.flatMap((page) => page.issues) ?? [];
  const total = issuesQuery.data?.pages[0]?.pagination.total ?? 0;
  const languageOptions = meta.data?.languages ?? [];
  const visibleLanguages = showAllLanguages
    ? languageOptions
    : languageOptions.filter((option, index) => index < 10 || languages.includes(option.value));
  const categoryCounts = Object.fromEntries((meta.data?.categories ?? []).map((item) => [item.value, item.count]));
  const lastSync = stats.data?.lastSync?.issues;

  const resetFilters = () => {
    setSearch('');
    setLanguages([]);
    setCategories([]);
    setOnlyAvailable(true);
    setSort('updated');
    setBands([]);
    setHideTemplated(true);
    clearRepo();
  };

  return (
    <div className="projects-layout">
      <aside className="filters-panel glass-card">
        <div className="panel-heading">
          <FiFilter />
          <h3>Filters</h3>
        </div>
        <label className="search-field">
          <FiSearch />
          <input
            type="search"
            value={search}
            placeholder="Search title, repo, label..."
            aria-label="Search issues"
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        <label className="toggle-row">
          <input type="checkbox" checked={onlyAvailable} onChange={(event) => setOnlyAvailable(event.target.checked)} />
          <span>
            Only available issues
            <small>Hide issues that are assigned, claimed in comments, have an open PR, or are stale.</small>
          </span>
        </label>

        {analysisAvailable ? (
          <div className="filter-group">
            <h4>Difficulty <span className="ai-tag" title="Estimated by AI from the issue text">AI</span></h4>
            <div className="quick-filters">
              {DIFFICULTY_BANDS.map((band) => {
                const count = (meta.data?.difficulty ?? [])
                  .filter((item) => band.levels.includes(item.value))
                  .reduce((sum, item) => sum + item.count, 0);
                return (
                  <button
                    key={band.value}
                    type="button"
                    className={`choice-chip ${bands.includes(band.value) ? 'choice-chip--on' : ''}`}
                    aria-pressed={bands.includes(band.value)}
                    onClick={() => setBands(toggle(bands, band.value))}
                  >
                    {band.label} <small className="pill-count">{count}</small>
                  </button>
                );
              })}
            </div>
            {myBands.length && bands.join() === myBands.join() ? (
              <small className="muted">Based on your experience level. Choose any, or none to see all.</small>
            ) : null}
            <label className="check-pill check-pill--plain">
              <input type="checkbox" checked={hideTemplated} onChange={(event) => setHideTemplated(event.target.checked)} />
              <span>Hide templated and mass-produced issues</span>
            </label>
          </div>
        ) : null}

        <div className="filter-group">
          <h4>Type</h4>
          <div className="checkbox-grid checkbox-grid--single">
            {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
              <label key={value} className="check-pill">
                <input
                  type="checkbox"
                  checked={categories.includes(value)}
                  onChange={() => setCategories(toggle(categories, value))}
                />
                <span>{label}</span>
                {categoryCounts[value] ? <small className="pill-count">{categoryCounts[value]}</small> : null}
              </label>
            ))}
          </div>
        </div>

        <div className="filter-group">
          <h4>Language</h4>
          {myLanguages.length ? (
            <div className="quick-filters">
              <button
                type="button"
                className={`choice-chip ${sameSet(languages, myLanguages) ? 'choice-chip--on' : ''}`}
                onClick={() => setLanguages(myLanguages)}
              >
                My languages
              </button>
              <button
                type="button"
                className={`choice-chip ${languages.length === 0 ? 'choice-chip--on' : ''}`}
                onClick={() => setLanguages([])}
              >
                All languages
              </button>
            </div>
          ) : null}
          {meta.isPending ? <p className="muted">Loading...</p> : null}
          <div className="checkbox-grid">
            {visibleLanguages.map((option) => (
              <label key={option.value} className="check-pill">
                <input
                  type="checkbox"
                  checked={languages.includes(option.value)}
                  onChange={() => setLanguages(toggle(languages, option.value))}
                />
                <span>{option.value}</span>
              </label>
            ))}
          </div>
          {languageOptions.length > 10 ? (
            <button type="button" className="text-btn" onClick={() => setShowAllLanguages((value) => !value)}>
              {showAllLanguages ? 'Show fewer' : `Show all ${languageOptions.length}`}
            </button>
          ) : null}
        </div>

        <button className="secondary-btn full-width" type="button" onClick={resetFilters}>
          <FiRefreshCw /> Reset filters
        </button>
      </aside>

      <div className="projects-content">
        <div className="results-toolbar">
          <div className="section-heading compact">
            <p>Beginner-friendly issues{lastSync ? ` · synced from GitHub ${timeAgo(lastSync)}` : ''}</p>
            <h2>
              {issuesQuery.isPending ? 'Loading issues...' : `${total.toLocaleString()} issue${total === 1 ? '' : 's'}`}
            </h2>
          </div>
          <label className="sort-select">
            <span>Sort by</span>
            <select value={sort} onChange={(event) => setSort(event.target.value)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {!repo && issuesQuery.isSuccess && total > 0 ? (
          <p className="muted results-note">
            Showing up to 3 issues per repository so results stay varied. Use a project&apos;s
            &quot;beginner-friendly issues&quot; link to see all of its issues.
          </p>
        ) : null}

        {repo ? (
          <div className="active-filter">
            Showing issues from <strong>{repo}</strong>
            <button type="button" className="icon-btn" aria-label="Show issues from all repositories" onClick={clearRepo}>
              <FiX />
            </button>
          </div>
        ) : null}

        {issuesQuery.isError ? (
          <div className="empty-state">
            <p>{getErrorMessage(issuesQuery.error, 'Could not load issues.')}</p>
            <button type="button" className="secondary-btn" onClick={() => issuesQuery.refetch()}>
              Try again
            </button>
          </div>
        ) : null}

        <div className={`issue-list ${issuesQuery.isPlaceholderData ? 'is-stale' : ''}`}>
          {issues.map((issue) => (
            <IssueCard key={issue._id} issue={issue} />
          ))}
        </div>

        {issuesQuery.isSuccess && issues.length === 0 ? (
          <div className="empty-state">
            {stats.data && !lastSync
              ? 'No issues synced yet. Run "npm run sync" in the backend to fetch live issues from GitHub.'
              : 'No issues match your filters.'}
          </div>
        ) : null}

        {issuesQuery.hasNextPage ? (
          <div className="load-more-wrap">
            <button
              type="button"
              className="secondary-btn"
              disabled={issuesQuery.isFetchingNextPage}
              onClick={() => issuesQuery.fetchNextPage()}
            >
              {issuesQuery.isFetchingNextPage ? 'Loading...' : 'Load more'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default IssuesPage;
