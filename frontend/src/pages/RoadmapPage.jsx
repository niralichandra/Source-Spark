import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FiAlertTriangle, FiBookOpen, FiCheck, FiExternalLink, FiFlag, FiGitPullRequest, FiRefreshCw, FiTarget } from 'react-icons/fi';
import api, { getErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { ROADMAP_KEY, useRoadmap, useRoadmapGoals } from '../hooks/queries';

const LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Java', 'C++', 'C#', 'Ruby', 'PHP', 'Kotlin', 'Swift', 'Dart', 'C'];
const DIFFICULTY = { 1: 'Trivial', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Expert' };

function GoalPicker({ onCancel, onCreated }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const goals = useRoadmapGoals();
  const [goal, setGoal] = useState(user?.profile?.goal ?? 'first-pr');
  const [language, setLanguage] = useState('');
  const selected = goals.data?.find((item) => item.id === goal);

  const create = useMutation({
    mutationFn: () => api.post('/roadmaps', { goal, ...(selected?.needsLanguage ? { language } : {}) }).then((res) => res.data.roadmap),
    onSuccess: (roadmap) => {
      queryClient.setQueryData(ROADMAP_KEY, roadmap);
      onCreated?.();
    },
  });

  const languageOptions = LANGUAGES.filter((name) => !(user?.profile?.languages ?? []).includes(name));

  return (
    <section className="glass-card goal-picker">
      <p className="eyebrow">Your roadmap</p>
      <h2>What do you want to achieve?</h2>
      <p className="muted">
        We&apos;ll build a step-by-step plan from guides and real, currently available issues that fit your profile.
      </p>

      <div className="option-cards goal-cards">
        {(goals.data ?? []).map((item) => (
          <label key={item.id} className={`option-card ${goal === item.id ? 'option-card--on' : ''}`}>
            <input type="radio" name="goal" checked={goal === item.id} onChange={() => setGoal(item.id)} />
            <strong>{item.title}</strong>
            <span>{item.description}</span>
          </label>
        ))}
      </div>

      {selected?.needsLanguage ? (
        <label className="field goal-language">
          <span>Which language do you want to learn?</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="">Choose a language</option>
            {languageOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      ) : null}

      {create.isError ? <div className="error-box" role="alert">{getErrorMessage(create.error, 'Could not create your roadmap')}</div> : null}

      <div className="profile-actions">
        {onCancel ? <button type="button" className="text-btn" onClick={onCancel}>Cancel</button> : null}
        <button
          type="button"
          className="primary-btn"
          disabled={create.isPending || !goals.data || (selected?.needsLanguage && !language)}
          onClick={() => create.mutate()}
        >
          {create.isPending ? 'Building your roadmap...' : 'Build my roadmap'}
        </button>
      </div>
    </section>
  );
}

function StepCheck({ done, label, onToggle, disabled }) {
  return (
    <button
      type="button"
      className={`done-toggle ${done ? 'done-toggle--active' : ''}`}
      aria-pressed={done}
      aria-label={label}
      onClick={onToggle}
      disabled={disabled}
    >
      {done ? <FiCheck /> : null}
    </button>
  );
}

function IssueStep({ step, onToggle, onReplace, busy }) {
  const issue = step.issue;
  const difficulty = issue?.analysis?.difficulty ?? step.snapshot?.difficulty;

  return (
    <div className={`roadmap-step roadmap-step--issue ${step.status === 'done' ? 'is-done' : ''}`}>
      <StepCheck
        done={step.status === 'done'}
        label={`Mark "${step.title}" as done`}
        onToggle={() => onToggle(step.status === 'done' ? 'todo' : 'done')}
        disabled={busy}
      />
      <div className="roadmap-step__body">
        <div className="roadmap-step__meta">
          <FiTarget /> {step.snapshot?.repoFullName}
          {difficulty ? <span className={`difficulty-badge difficulty-badge--${difficulty}`}>{DIFFICULTY[difficulty]}</span> : null}
        </div>
        {issue ? <Link to={`/dashboard/issues/${issue._id}`} className="roadmap-step__title">{step.title}</Link> : <strong>{step.title}</strong>}
        <p className="roadmap-step__why">{step.why}</p>

        {step.status === 'done' && step.completedBy === 'auto' && step.pullRequestUrl ? (
          <a href={step.pullRequestUrl} target="_blank" rel="noreferrer" className="merged-note">
            <FiGitPullRequest /> Your pull request was merged
          </a>
        ) : null}

        {step.taken ? (
          <div className="taken-note">
            <FiAlertTriangle /> Someone else is working on this now, or it was closed.
            <button type="button" className="secondary-btn" onClick={onReplace} disabled={busy}>
              <FiRefreshCw /> Replace
            </button>
          </div>
        ) : null}

        {step.status !== 'done' && !step.taken ? (
          <a href={step.url} target="_blank" rel="noreferrer" className="link-chip">
            Open on GitHub <FiExternalLink />
          </a>
        ) : null}
      </div>
    </div>
  );
}

function LinkStep({ step, onToggle, busy }) {
  const internal = step.url?.startsWith('/');
  const Icon = step.kind === 'program' ? FiFlag : FiBookOpen;
  return (
    <div className={`roadmap-step ${step.status === 'done' ? 'is-done' : ''}`}>
      <StepCheck
        done={step.status === 'done'}
        label={`Mark "${step.title}" as done`}
        onToggle={() => onToggle(step.status === 'done' ? 'todo' : 'done')}
        disabled={busy}
      />
      <div className="roadmap-step__body">
        <div className="roadmap-step__meta"><Icon /> {step.kind === 'program' ? 'Program' : step.source}</div>
        {internal ? (
          <Link to={step.url} className="roadmap-step__title">{step.title}</Link>
        ) : (
          <a href={step.url} target="_blank" rel="noreferrer" className="roadmap-step__title">
            {step.title} <FiExternalLink />
          </a>
        )}
        <p className="roadmap-step__why">{step.why}</p>
      </div>
    </div>
  );
}

function RoadmapView({ roadmap, onChangeGoal }) {
  const queryClient = useQueryClient();
  const { setUser, user } = useAuth();

  const stepAction = useMutation({
    mutationFn: ({ key, action, status }) =>
      (action === 'replace'
        ? api.post(`/roadmaps/current/steps/${encodeURIComponent(key)}/replace`)
        : api.patch(`/roadmaps/current/steps/${encodeURIComponent(key)}`, { status })
      ).then((res) => res.data.roadmap),
    onSuccess: (updated, { kind, resourceId, status }) => {
      queryClient.setQueryData(ROADMAP_KEY, updated);
      // Learning steps are the contributor-roadmap modules: keep the account's progress in sync.
      if (kind === 'learn' && user) {
        const progress = new Set(user.roadmapProgress ?? []);
        if (status === 'done') progress.add(resourceId);
        else progress.delete(resourceId);
        setUser({ ...user, roadmapProgress: [...progress] });
      }
    },
  });

  const percent = roadmap.progress.total ? Math.round((roadmap.progress.done / roadmap.progress.total) * 100) : 0;

  return (
    <div className="dashboard-stack">
      <section className="glass-card roadmap-header">
        <div>
          <p className="eyebrow">
            Your roadmap{roadmap.generatedBy === 'ai' ? <span className="ai-tag">AI</span> : null}
          </p>
          <h2>{roadmap.title}</h2>
          <p>{roadmap.intro}</p>
          {roadmap.homeProject ? (
            <p className="muted">
              Home project: <strong>{roadmap.homeProject.fullName}</strong>
            </p>
          ) : null}
        </div>
        <div className="roadmap-progress">
          <strong>{roadmap.progress.done} / {roadmap.progress.total}</strong>
          <div className="progress-bar" role="img" aria-label={`${percent}% complete`}>
            <i style={{ width: `${percent}%` }} />
          </div>
          <button type="button" className="text-btn" onClick={onChangeGoal}>Change goal</button>
        </div>
      </section>

      {roadmap.warnings?.length ? (
        <div className="info-banner"><FiAlertTriangle /> <span>{roadmap.warnings[0]}</span></div>
      ) : null}
      {stepAction.isError ? <div className="error-box" role="alert">{getErrorMessage(stepAction.error, 'Something went wrong')}</div> : null}

      <ol className="roadmap-stages">
        {roadmap.stages.map((stage, index) => {
          const stageDone = stage.steps.every((step) => step.status !== 'todo');
          return (
            <li key={stage.key} className={`roadmap-stage glass-card ${stageDone ? 'is-done' : ''}`}>
              <div className="roadmap-stage__head">
                <span className="roadmap-stage__number">{stageDone ? <FiCheck /> : index + 1}</span>
                <div>
                  <h3>{stage.title}</h3>
                  <p className="muted">{stage.description}</p>
                </div>
              </div>
              <div className="roadmap-steps">
                {stage.steps.map((step) =>
                  step.kind === 'issue' ? (
                    <IssueStep
                      key={step.key}
                      step={step}
                      busy={stepAction.isPending}
                      onToggle={(status) => stepAction.mutate({ key: step.key, kind: step.kind, status })}
                      onReplace={() => stepAction.mutate({ key: step.key, action: 'replace' })}
                    />
                  ) : (
                    <LinkStep
                      key={step.key}
                      step={step}
                      busy={stepAction.isPending}
                      onToggle={(status) => stepAction.mutate({ key: step.key, kind: step.kind, resourceId: step.resourceId, status })}
                    />
                  )
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <p className="muted results-note">
        Issue steps are ticked automatically when a pull request from your connected GitHub account closes them
        (checked every few hours). You can also tick any step yourself.
      </p>
    </div>
  );
}

function RoadmapPage() {
  const roadmap = useRoadmap();
  const [picking, setPicking] = useState(false);

  if (roadmap.isPending) return <div className="loading-state">Loading your roadmap...</div>;
  if (roadmap.isError) return <div className="empty-state">{getErrorMessage(roadmap.error, 'Could not load your roadmap.')}</div>;

  if (!roadmap.data || picking) {
    return (
      <GoalPicker
        key={picking ? 'change' : 'new'}
        onCancel={roadmap.data ? () => setPicking(false) : undefined}
        onCreated={() => setPicking(false)}
      />
    );
  }

  return <RoadmapView roadmap={roadmap.data} onChangeGoal={() => setPicking(true)} />;
}

export default RoadmapPage;
