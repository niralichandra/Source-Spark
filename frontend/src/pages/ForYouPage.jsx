import { Link } from 'react-router-dom';
import { FiRefreshCw, FiUser } from 'react-icons/fi';
import { getErrorMessage } from '../api';
import IssueCard from '../components/IssueCard';
import { useRecommendations } from '../hooks/queries';
import { useDismissRecommendation } from '../hooks/useDismiss';

function ForYouPage() {
  const recommendations = useRecommendations(20);
  const dismiss = useDismissRecommendation('for-you');
  const issues = recommendations.data?.issues ?? [];

  return (
    <div className="dashboard-stack">
      <section className="section-heading compact section-heading--row">
        <div>
          <p>Recommended for you</p>
          <h2>Issues that fit your skills, level and time</h2>
        </div>
        <button
          type="button"
          className="secondary-btn"
          onClick={() => recommendations.refetch()}
          disabled={recommendations.isFetching}
        >
          <FiRefreshCw /> {recommendations.isFetching ? 'Refreshing...' : 'Refresh'}
        </button>
      </section>

      {recommendations.data && !recommendations.data.profileComplete ? (
        <div className="info-banner">
          <FiUser />
          <span>
            These are general picks. <Link to="/dashboard/profile">Add your languages, level and interests</Link> to get
            recommendations tailored to you.
          </span>
        </div>
      ) : null}

      {recommendations.isPending ? <div className="loading-state">Finding issues for you...</div> : null}
      {recommendations.isError ? (
        <div className="empty-state">{getErrorMessage(recommendations.error, 'Could not load recommendations.')}</div>
      ) : null}

      {recommendations.isSuccess && issues.length === 0 ? (
        <div className="empty-state">
          <p>No recommendations right now. New issues arrive with every GitHub sync.</p>
          <Link to="/dashboard/issues" className="secondary-btn">Browse all issues</Link>
        </div>
      ) : null}

      <div className="issue-list">
        {issues.map((issue) => (
          <IssueCard key={issue._id} issue={issue} context="for-you" onDismiss={() => dismiss(issue._id)} />
        ))}
      </div>

      {issues.length ? (
        <p className="muted results-note">
          Ranked by how well each issue matches your languages, experience level, interests and available time, plus how
          welcoming and active the project is. &quot;Not for me&quot; hides an issue and improves future picks.
        </p>
      ) : null}
    </div>
  );
}

export default ForYouPage;
