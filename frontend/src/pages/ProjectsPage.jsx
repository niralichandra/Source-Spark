import { useMemo, useState } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { FiFilter, FiRefreshCw, FiSearch } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import ProjectCard from '../components/ProjectCard';
import useDebouncedValue from '../hooks/useDebouncedValue';
import { useProjectMeta } from '../hooks/queries';

const PAGE_SIZE = 12;
const COLLAPSED_OPTION_COUNT = 10;

const SORT_OPTIONS = [
  { value: 'stars', label: 'Most stars' },
  { value: 'issues', label: 'Most beginner issues' },
  { value: 'activity', label: 'Most active' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'name', label: 'Name (A–Z)' },
];

const toggle = (values, value) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

function CheckboxFilter({ title, options, selected, onChange }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded
    ? options
    : options.filter((option, index) => index < COLLAPSED_OPTION_COUNT || selected.includes(option.value));

  return (
    <div className="filter-group">
      <h4>{title}</h4>
      <div className="checkbox-grid">
        {visible.map((option) => (
          <label key={option.value} className="check-pill">
            <input
              type="checkbox"
              checked={selected.includes(option.value)}
              onChange={() => onChange(toggle(selected, option.value))}
            />
            <span>{option.value}</span>
          </label>
        ))}
      </div>
      {options.length > COLLAPSED_OPTION_COUNT ? (
        <button type="button" className="text-btn" onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Show fewer' : `Show all ${options.length}`}
        </button>
      ) : null}
    </div>
  );
}

function RadioFilter({ title, name, options, value, onChange }) {
  return (
    <div className="filter-group">
      <h4>{title}</h4>
      <div className="radio-stack">
        {['', ...options].map((option) => (
          <label key={option || 'any'}>
            <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />
            <span>{option || 'Any'}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function ProjectsPage() {
  const [search, setSearch] = useState('');
  const [selectedTech, setSelectedTech] = useState([]);
  const [selectedLanguages, setSelectedLanguages] = useState([]);
  const [activityLevel, setActivityLevel] = useState('');
  const [competitionLevel, setCompetitionLevel] = useState('');
  const [sort, setSort] = useState('stars');

  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const meta = useProjectMeta();

  const filters = useMemo(
    () => ({
      search: debouncedSearch || undefined,
      language: selectedLanguages.join(',') || undefined,
      techStack: selectedTech.join(',') || undefined,
      activityLevel: activityLevel || undefined,
      competitionLevel: competitionLevel || undefined,
      sort,
    }),
    [debouncedSearch, selectedLanguages, selectedTech, activityLevel, competitionLevel, sort]
  );

  const projectsQuery = useInfiniteQuery({
    queryKey: ['projects', 'list', filters],
    queryFn: ({ pageParam, signal }) =>
      api.get('/projects', { params: { ...filters, page: pageParam, limit: PAGE_SIZE }, signal }).then((res) => res.data),
    initialPageParam: 1,
    getNextPageParam: ({ pagination }) =>
      pagination.page < pagination.totalPages ? pagination.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

  const projects = projectsQuery.data?.pages.flatMap((page) => page.projects) ?? [];
  const total = projectsQuery.data?.pages[0]?.pagination.total ?? 0;

  const resetFilters = () => {
    setSearch('');
    setSelectedTech([]);
    setSelectedLanguages([]);
    setActivityLevel('');
    setCompetitionLevel('');
    setSort('stars');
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
            placeholder="Search name, topic, stack..."
            aria-label="Search projects"
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>

        {meta.data ? (
          <>
            <CheckboxFilter
              title="Language"
              options={meta.data.languages}
              selected={selectedLanguages}
              onChange={setSelectedLanguages}
            />
            <CheckboxFilter
              title="Tech Stack"
              options={meta.data.techStacks}
              selected={selectedTech}
              onChange={setSelectedTech}
            />
            <RadioFilter
              title="Activity Level"
              name="activity"
              options={meta.data.activityLevels}
              value={activityLevel}
              onChange={setActivityLevel}
            />
            <RadioFilter
              title="Competition Level"
              name="competition"
              options={meta.data.competitionLevels}
              value={competitionLevel}
              onChange={setCompetitionLevel}
            />
          </>
        ) : (
          <p className="muted">{meta.isError ? 'Filters unavailable.' : 'Loading filters...'}</p>
        )}

        <button className="secondary-btn full-width" type="button" onClick={resetFilters}>
          <FiRefreshCw /> Reset filters
        </button>
      </aside>

      <div className="projects-content">
        <div className="results-toolbar">
          <div className="section-heading compact">
            <p>OSS Projects</p>
            <h2>
              {projectsQuery.isPending ? 'Loading projects...' : `${total.toLocaleString()} project${total === 1 ? '' : 's'}`}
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

        {projectsQuery.isError ? (
          <div className="empty-state">
            <p>{getErrorMessage(projectsQuery.error, 'Could not load projects.')}</p>
            <button type="button" className="secondary-btn" onClick={() => projectsQuery.refetch()}>
              Try again
            </button>
          </div>
        ) : null}

        <div className={`project-grid ${projectsQuery.isPlaceholderData ? 'is-stale' : ''}`}>
          {projects.map((project) => (
            <ProjectCard key={project._id} project={project} />
          ))}
        </div>

        {projectsQuery.isSuccess && projects.length === 0 ? (
          <div className="empty-state">No projects match your filters.</div>
        ) : null}

        {projectsQuery.hasNextPage ? (
          <div className="load-more-wrap">
            <button
              type="button"
              className="secondary-btn"
              disabled={projectsQuery.isFetchingNextPage}
              onClick={() => projectsQuery.fetchNextPage()}
            >
              {projectsQuery.isFetchingNextPage ? 'Loading...' : 'Load more'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default ProjectsPage;
