import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import api, { getErrorMessage } from '../api';
import IssueCard from '../components/IssueCard';
import ProjectCard from '../components/ProjectCard';

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'issue', label: 'Issues' },
  { value: 'project', label: 'Projects' },
];

function SavedPage() {
  const [tab, setTab] = useState('all');
  const saved = useQuery({
    queryKey: ['me', 'saved', 'list'],
    queryFn: ({ signal }) => api.get('/me/saved', { signal }).then((res) => res.data.items),
  });

  const items = (saved.data ?? []).filter((entry) => tab === 'all' || entry.itemType === tab);
  const count = (type) => (saved.data ?? []).filter((entry) => entry.itemType === type).length;

  return (
    <div className="dashboard-stack">
      <div className="tab-row" role="tablist">
        {TABS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={tab === option.value}
            className={`tab-btn ${tab === option.value ? 'tab-btn--on' : ''}`}
            onClick={() => setTab(option.value)}
          >
            {option.label}
            {option.value !== 'all' && saved.data ? <span className="pill-count">{count(option.value)}</span> : null}
          </button>
        ))}
      </div>

      {saved.isPending ? <div className="loading-state">Loading saved items...</div> : null}
      {saved.isError ? <div className="empty-state">{getErrorMessage(saved.error, 'Could not load saved items.')}</div> : null}

      {saved.isSuccess && items.length === 0 ? (
        <div className="empty-state">
          <p>Nothing saved yet. Use the bookmark icon on any issue or project to keep it here.</p>
          <Link to="/dashboard/issues" className="secondary-btn">Find issues</Link>
        </div>
      ) : null}

      <div className="saved-list">
        {items.map((entry) =>
          entry.itemType === 'issue' ? (
            <IssueCard key={entry.item._id} issue={entry.item} context="saved" />
          ) : (
            <ProjectCard key={entry.item._id} project={entry.item} context="saved" />
          )
        )}
      </div>
    </div>
  );
}

export default SavedPage;
