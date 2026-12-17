import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function ProtectedRoute() {
  const { status, isAuthenticated, user, retry } = useAuth();
  const location = useLocation();

  if (status === 'checking') {
    return (
      <div className="app-shell app-shell--centered">
        <div className="spinner-card">
          <div className="spinner" />
          <p>Checking your session...</p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="app-shell app-shell--centered">
        <div className="spinner-card">
          <p>Cannot reach the server right now.</p>
          <button type="button" className="primary-btn" onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />;
  }

  // New users set up their profile once (they can skip it).
  if (!user.onboarded && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  return <Outlet />;
}

export default ProtectedRoute;
