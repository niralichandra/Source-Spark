import { Link } from 'react-router-dom';
import { FiArrowRight, FiSearch, FiSliders, FiUsers, FiGithub } from 'react-icons/fi';
import FAQAccordion from '../components/FAQAccordion';
import AnimatedCounter from '../components/AnimatedCounter';
import { useStats } from '../hooks/queries';

const features = [
  {
    icon: FiUsers,
    title: 'Built for Contributors',
    text: 'Find repositories that match your skill level, stack, and contribution goals without endless manual searching.',
  },
  {
    icon: FiSearch,
    title: 'Fast Search',
    text: 'Search projects by name, topic, language, and tech stack with rich metadata in one place.',
  },
  {
    icon: FiSliders,
    title: 'Precision Filters',
    text: 'Narrow projects by activity, competition, language, and stack to find the right fit.',
  },
];

const steps = [
  { step: '01', title: 'Set Your Filters', text: 'Choose your language, the kind of issue you want, and how much competition you can handle.' },
  { step: '02', title: 'Pick an Available Issue', text: 'Only issues nobody is already working on, from projects that are actually active.' },
  { step: '03', title: 'Start Contributing', text: 'Open the issue, follow the contributor roadmap, and ship your first PR.' },
];

const faqs = [
  {
    question: 'How does Source Spark find relevant repositories?',
    answer:
      'You search and filter projects by language, tech stack, activity, and competition level. Personalized, AI-assisted recommendations based on your GitHub profile are on the roadmap.',
  },
  {
    question: 'Is Source Spark free?',
    answer: 'Yes. It is free and open source under the MIT license, and you can self-host it.',
  },
  {
    question: 'Where does the project data come from?',
    answer:
      'Straight from GitHub. Repositories and their beginner-friendly issues are synced automatically several times a day, and activity and competition levels are calculated from real commit, pull request, and issue data.',
  },
  {
    question: 'What does "available" mean for an issue?',
    answer:
      'An issue counts as available when nobody is assigned, no one has recently asked to work on it, no open pull request is already fixing it, and it has had activity in the last six months.',
  },
  {
    question: 'Is the app mobile friendly?',
    answer: 'Yes. The layout, cards, and tables adapt to smaller screens.',
  },
  {
    question: 'Can I contribute to Source Spark itself?',
    answer: 'Absolutely. Issues and pull requests are welcome on the project repository.',
  },
];

function HeroMetrics() {
  const { data } = useStats();

  // Only show real numbers; render nothing until they arrive (or if the API is unreachable).
  if (!data) return null;

  return (
    <div className="hero-metrics">
      <div>
        <strong><AnimatedCounter end={data.projects} /></strong>
        <span>Projects indexed</span>
      </div>
      <div>
        <strong><AnimatedCounter end={data.openIssues} /></strong>
        <span>Available beginner issues</span>
      </div>
      <div>
        <strong><AnimatedCounter end={data.languages} /></strong>
        <span>Languages</span>
      </div>
    </div>
  );
}

function LandingPage() {
  return (
    <div className="landing-page">
      <section className="hero-section">
        <div className="hero-badge">
          <FiGithub /> Free &amp; open source
        </div>
        <h1>Find your way into open source</h1>
        <p>
          Discover active repositories, compare contribution difficulty, and focus your time on projects that actually fit your stack.
        </p>
        <div className="hero-actions">
          <Link to="/signup" className="primary-btn">
            Get Started <FiArrowRight />
          </Link>
          <Link to="/signin" className="secondary-btn">
            Sign In
          </Link>
        </div>
        <HeroMetrics />
      </section>

      <section className="section-block" id="features">
        <div className="section-heading">
          <p>Why Source Spark</p>
          <h2>Built to reduce noise and surface opportunities</h2>
        </div>
        <div className="feature-grid">
          {features.map((feature) => {
            const FeatureIcon = feature.icon;

            return (
              <article key={feature.title} className="glass-card feature-card">
                <FeatureIcon />
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section-block split-block" id="how-it-works">
        <div className="section-heading">
          <p>How It Works</p>
          <h2>Three steps from discovery to contribution</h2>
        </div>
        <div className="steps-grid">
          {steps.map((item) => (
            <article key={item.step} className="step-card">
              <span>{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="section-block split-block" id="faq">
        <div className="section-heading">
          <p>FAQ</p>
          <h2>Common questions before you start contributing</h2>
        </div>
        <FAQAccordion items={faqs} />
      </section>

      <section className="section-block cta-strip">
        <div>
          <p>Ready to dive into open source?</p>
          <h2>Find a project that fits your skills today.</h2>
        </div>
        <Link to="/signup" className="primary-btn">
          Create free account <FiArrowRight />
        </Link>
      </section>

      <footer className="site-footer">
        <div>
          <strong>Platform</strong>
          <a href="#features">Features</a>
          <a href="#how-it-works">How it works</a>
          <a href="#faq">FAQ</a>
        </div>
        <div>
          <strong>Account</strong>
          <Link to="/signin">Sign in</Link>
          <Link to="/signup">Create account</Link>
        </div>
        <div>
          <strong>Source Spark</strong>
          <span className="muted">Free and open source under the MIT License.</span>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
