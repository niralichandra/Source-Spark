import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { FiBookmark, FiBookOpen, FiGrid, FiLayout, FiLogOut, FiMap, FiMenu, FiSearch, FiSettings, FiStar, FiTarget, FiUser, FiX } from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';

const navItems = [
  { to: '/dashboard/home', label: 'Home', title: 'Dashboard', icon: FiLayout },
  { to: '/dashboard/for-you', label: 'For You', title: 'For You', icon: FiStar },
  { to: '/dashboard/roadmap', label: 'My Roadmap', title: 'My Roadmap', icon: FiMap },
  { to: '/dashboard/issues', label: 'Find Issues', title: 'Find Issues', icon: FiTarget },
  { to: '/dashboard/projects', label: 'OSS Projects', title: 'OSS Projects', icon: FiSearch },
  { to: '/dashboard/sheet', label: 'Learning Guide', title: 'Learning Guide', icon: FiGrid },
  { to: '/dashboard/oss-programs', label: 'OSS Programs', title: 'OSS Programs', icon: FiBookOpen },
  { to: '/dashboard/saved', label: 'Saved', title: 'Saved', icon: FiBookmark },
  { to: '/dashboard/profile', label: 'Profile', title: 'Your Profile', icon: FiUser },
];

const adminItem = { to: '/dashboard/admin', label: 'Admin', title: 'System Status', icon: FiSettings };

// Detail pages take their section's title.
const DETAIL_TITLES = [
  { prefix: '/dashboard/issues/', title: 'Issue' },
  { prefix: '/dashboard/projects/', title: 'Project' },
];

function DashboardLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  const items = user?.isAdmin ? [...navItems, adminItem] : navItems;
  const title =
    items.find((item) => item.to === location.pathname)?.title ||
    DETAIL_TITLES.find((entry) => location.pathname.startsWith(entry.prefix))?.title ||
    'Dashboard';

  return (
    <div className="dashboard-shell">
      <aside className={`sidebar ${menuOpen ? 'sidebar--open' : ''}`}>
        <div className="brand-block">
          <div className="brand-mark">S</div>
          <div>
            <p className="brand-name">Source Spark</p>
            <span className="brand-tag">Open source discovery</span>
          </div>
          <button
            type="button"
            className="icon-btn mobile-only sidebar-toggle"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="sidebar-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>

        <nav className="sidebar-nav" id="sidebar-nav">
          {items.map((item) => {
            const NavIcon = item.icon;

            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                <NavIcon />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <Link to="/dashboard/profile" className="sidebar-user" onClick={() => setMenuOpen(false)}>
          <img src={user?.avatar} alt="" />
          <div>
            <strong>{user?.name}</strong>
            <p>{user?.githubLogin ? `@${user.githubLogin}` : user?.email}</p>
          </div>
        </Link>

        <button className="logout-btn" onClick={logout} type="button">
          <FiLogOut />
          Logout
        </button>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div>
            <p className="topbar-kicker">Workspace</p>
            <h1>{title}</h1>
          </div>
        </header>
        <section className="dashboard-content">
          <Outlet />
        </section>
      </main>
    </div>
  );
}

export default DashboardLayout;
