import { useState } from 'react';
import { FiCheck } from 'react-icons/fi';

const POPULAR_LANGUAGES = [
  'JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Java', 'C++',
  'C#', 'Ruby', 'PHP', 'Kotlin', 'Swift', 'Dart', 'C',
];
const MAX_LANGUAGES = 10;

const EXPERIENCE = [
  { value: 'beginner', label: 'Beginner', text: 'New to open source, or just getting comfortable with Git and pull requests.' },
  { value: 'intermediate', label: 'Intermediate', text: 'A few contributions merged; comfortable reading an unfamiliar codebase.' },
  { value: 'advanced', label: 'Advanced', text: 'Regular contributor, comfortable with larger features and reviews.' },
];

const INTERESTS = [
  { value: 'documentation', label: 'Documentation' },
  { value: 'bug-fixes', label: 'Bug fixes' },
  { value: 'features', label: 'New features' },
  { value: 'testing', label: 'Testing' },
  { value: 'frontend', label: 'Frontend' },
  { value: 'backend', label: 'Backend' },
  { value: 'devops', label: 'DevOps & tooling' },
  { value: 'data-ml', label: 'Data & ML' },
  { value: 'mobile', label: 'Mobile' },
  { value: 'design', label: 'Design & UX' },
];

const HOURS = [
  { value: 2, label: '1–2 hours' },
  { value: 5, label: '3–5 hours' },
  { value: 10, label: '6–10 hours' },
  { value: 20, label: '10+ hours' },
];

const GOALS = [
  { value: 'first-pr', label: 'Get my first pull request merged' },
  { value: 'regular-contributor', label: 'Become a regular contributor to a project' },
  { value: 'mentorship-program', label: 'Prepare for GSoC, Outreachy or another program' },
  { value: 'learn-language', label: 'Learn a new language or stack' },
  { value: 'portfolio', label: 'Build my portfolio' },
];

const toggle = (values, value) =>
  values.includes(value) ? values.filter((item) => item !== value) : [...values, value];

/**
 * Edits profile preferences. `profile.detected` (from GitHub) is shown as guidance.
 * Calls onSubmit with { languages, experience, interests, hoursPerWeek, goal }.
 */
function ProfileForm({ profile = {}, onSubmit, submitLabel = 'Save', saving = false, children }) {
  const detected = profile.detected;
  const [languages, setLanguages] = useState(profile.languages ?? []);
  const [experience, setExperience] = useState(profile.experience ?? detected?.experience ?? 'beginner');
  const [interests, setInterests] = useState(profile.interests ?? []);
  const [hoursPerWeek, setHoursPerWeek] = useState(profile.hoursPerWeek ?? 5);
  const [goal, setGoal] = useState(profile.goal ?? 'first-pr');

  const detectedNames = (detected?.languages ?? []).map((language) => language.name);
  const languageOptions = [...new Set([...detectedNames, ...languages, ...POPULAR_LANGUAGES])];

  const handleSubmit = (event) => {
    event.preventDefault();
    onSubmit({ languages, experience, interests, hoursPerWeek, goal });
  };

  return (
    <form className="profile-form" onSubmit={handleSubmit}>
      <fieldset className="profile-section">
        <legend>Languages you want to contribute in</legend>
        <p className="muted">
          {detectedNames.length
            ? 'Pre-selected from your GitHub activity. Add or remove any.'
            : `Pick up to ${MAX_LANGUAGES}.`}
        </p>
        <div className="chip-grid">
          {languageOptions.map((name) => {
            const selected = languages.includes(name);
            return (
              <button
                key={name}
                type="button"
                className={`choice-chip ${selected ? 'choice-chip--on' : ''}`}
                aria-pressed={selected}
                disabled={!selected && languages.length >= MAX_LANGUAGES}
                onClick={() => setLanguages(toggle(languages, name))}
              >
                {selected ? <FiCheck /> : null}
                {name}
                {detectedNames.includes(name) ? <span className="chip-tag">GitHub</span> : null}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="profile-section">
        <legend>Experience</legend>
        {detected?.experience ? (
          <p className="muted">
            Based on your GitHub activity we&apos;d say <strong>{detected.experience}</strong>:{' '}
            {detected.experienceReasons?.join(' · ')}
          </p>
        ) : null}
        <div className="option-cards">
          {EXPERIENCE.map((option) => (
            <label key={option.value} className={`option-card ${experience === option.value ? 'option-card--on' : ''}`}>
              <input
                type="radio"
                name="experience"
                checked={experience === option.value}
                onChange={() => setExperience(option.value)}
              />
              <strong>{option.label}</strong>
              <span>{option.text}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="profile-section">
        <legend>What kind of work interests you?</legend>
        <div className="chip-grid">
          {INTERESTS.map((option) => {
            const selected = interests.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                className={`choice-chip ${selected ? 'choice-chip--on' : ''}`}
                aria-pressed={selected}
                onClick={() => setInterests(toggle(interests, option.value))}
              >
                {selected ? <FiCheck /> : null}
                {option.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="profile-section profile-section--split">
        <label className="field">
          <span>Time per week</span>
          <select value={hoursPerWeek} onChange={(event) => setHoursPerWeek(Number(event.target.value))}>
            {HOURS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Main goal</span>
          <select value={goal} onChange={(event) => setGoal(event.target.value)}>
            {GOALS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="profile-actions">
        {children}
        <button type="submit" className="primary-btn" disabled={saving}>
          {saving ? 'Saving...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default ProfileForm;
