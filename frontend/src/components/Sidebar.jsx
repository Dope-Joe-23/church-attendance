import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import apiClient from '../services/apiClient';
import authService from '../services/authService';
import {
  MdBusiness,
  MdChevronLeft,
  MdChevronRight,
  MdDashboard,
  MdFavoriteBorder,
  MdLogout,
  MdMenu,
  MdClose,
  MdAdminPanelSettings,
  MdPublic,
} from 'react-icons/md';
import { useChurchIdentity } from '../context/ChurchIdentityContext';
import '../styles/sidebar.css';

const Sidebar = ({ isAuthenticated, onLogout, isCollapsed, onToggleCollapse }) => {
  const { logo, churchName } = useChurchIdentity();
  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = authService.isAdmin();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [alertCount, setAlertCount] = useState(0);

  useEffect(() => {
    if (!isSidebarOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isSidebarOpen]);

  const getPageName = () => {
    const pageNames = {
      '/dashboard': 'Dashboard',
      '/': 'Dashboard',
      '/management': 'Church Management',
      '/management/services': 'Services',
      '/management/attendance': 'Attendance',
      '/management/members': 'Members',
      '/management/reports': 'Reports',
      '/website': 'Church Website',
      '/care': 'Care',
      '/invitations': 'Invitations',
    };
    return pageNames[location.pathname] || 'Church-in';
  };

  const isActive = (path) => {
    return location.pathname === path ||
      (path === '/dashboard' && location.pathname === '/') ||
      (path === '/management' && location.pathname.startsWith('/management'));
  };

  const toggleMobileSidebar = () => {
    setIsSidebarOpen(!isSidebarOpen);
  };

  const handleNavigation = (path) => {
    navigate(path);
    setIsSidebarOpen(false); // Close sidebar after navigation
  };

  const handleLogout = () => {
    authService.logout();
    if (onLogout) {
      onLogout();
    }
    navigate('/login');
  };

  React.useEffect(() => {
    if (!isAuthenticated || !isAdmin) {
      setAlertCount(0);
      return undefined;
    }

    let active = true;
    const fetchChronicAbsenteeCount = async () => {
      try {
        const response = await apiClient.get('/members/with_ten_absences/');
        if (active) setAlertCount(response.data.count || 0);
      } catch (error) {
        if (active) console.error('Error fetching chronic absentee count:', error);
      }
    };

    fetchChronicAbsenteeCount();
    return () => {
      active = false;
    };
  }, [isAuthenticated, isAdmin, location.pathname]);

  const navSections = isAdmin ? [
    {
      label: 'Overview',
      items: [
        { path: '/dashboard', icon: MdDashboard, label: 'Dashboard' },
      ],
    },
    {
      label: 'Operations',
      items: [
        { path: '/management', icon: MdBusiness, label: 'Church Management' },
        {
          path: '/care',
          icon: MdFavoriteBorder,
          label: 'Care',
          badge: alertCount > 99 ? '99+' : alertCount || null,
        },
      ],
    },
    {
      label: 'Administration',
      items: [
        { path: '/website', icon: MdPublic, label: 'Church Website' },
        { path: '/invitations', icon: MdAdminPanelSettings, label: 'Admin Office' },
      ],
    },
  ] : [
    {
      label: 'Operations',
      items: [
        { path: '/management', icon: MdBusiness, label: 'Church Management' },
      ],
    },
  ];

  return (
    <>
      {/* Top Navbar - visible on mobile/tablet */}
      <div className="top-navbar">
        <div className="navbar-logo">
          <img className="navbar-logo-img" src={logo} alt={`${churchName} logo`} />
          <span className="navbar-page-name">{getPageName()}</span>
        </div>
        <button
          type="button"
          className="sidebar-toggle"
          onClick={toggleMobileSidebar}
          aria-label={isSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={isSidebarOpen}
          aria-controls="app-sidebar"
        >
          {isSidebarOpen ? <MdClose size={24} aria-hidden="true" /> : <MdMenu size={24} aria-hidden="true" />}
        </button>
      </div>

      {/* Overlay for sidebar */}
      {isSidebarOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation menu"
          onClick={toggleMobileSidebar}
        />
      )}

      {/* Sidebar */}
      <aside
        id="app-sidebar"
        className={`sidebar ${isSidebarOpen ? 'open' : ''} ${isCollapsed ? 'collapsed' : ''}`}
        aria-label="Main navigation"
      >
        {/* Logo Section */}
        <div className="sidebar-logo">
          <img className="sidebar-logo-img" src={logo} alt={`${churchName} logo`} />
          <div className="sidebar-brand-text">
            <h1 className="logo-text">{churchName}</h1>
            <p>Attendance System</p>
          </div>
          <button
            type="button"
            className="sidebar-collapse-toggle"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <MdChevronRight size={19} /> : <MdChevronLeft size={19} />}
          </button>
        </div>

        {/* Navigation Menu */}
        {isAuthenticated && (
          <nav className="sidebar-nav" aria-label="Main menu">
            {navSections.map((section) => (
              <div className="sidebar-nav-section" key={section.label}>
                <p className="sidebar-section-label">{section.label}</p>
                <ul className="nav-list">
                  {section.items.map((item) => {
                    const IconComponent = item.icon;
                    return (
                      <li key={item.path} className="nav-item">
                        <button
                          type="button"
                          onClick={() => handleNavigation(item.path)}
                          className={`nav-link ${isActive(item.path) ? 'active' : ''}`}
                          title={item.label}
                          aria-current={isActive(item.path) ? 'page' : undefined}
                        >
                          <span className="nav-icon">
                            <IconComponent size={20} />
                          </span>
                          <span className="nav-label">{item.label}</span>
                          {item.badge && <span className="nav-badge">{item.badge}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        )}

        {/* Divider */}
        {isAuthenticated && <div className="sidebar-divider"></div>}

        {/* User Actions */}
        <div className="sidebar-footer">
          {isAuthenticated ? (
            <button type="button" className="logout-btn" onClick={handleLogout} title="Logout">
              <MdLogout size={18} />
              <span>Logout</span>
            </button>
          ) : (
            location.pathname !== '/login' && location.pathname !== '/register' && (
              <button type="button" className="login-btn" onClick={() => navigate('/login')}>
                Login
              </button>
            )
          )}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
