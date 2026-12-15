import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Sidebar, LoadingSpinner, NotificationRenderer } from './components';
import ProtectedRoute from './components/ProtectedRoute';
import {
  Home,
  Welcome,
  Login,
  CareDashboard,
  ChurchManagement,
  ChurchWebsiteAdmin,
  PublicCheckIn,
  PublicRegister,
} from './pages';
import InvitationCodesPage from './pages/InvitationCodes';
import authService from './services/authService';
import { useInternetStatus } from './hooks/useInternetStatus';
import './styles/index.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/sidebar.css';
import './styles/invitation-manager.css';
import './styles/checkin.css';
import './styles/register.css';
import './styles/admin-ui.css';

function AppContent() {
  const location = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isCollapsed, setIsCollapsed] = useState(false);
  
  // Monitor internet connectivity
  useInternetStatus();

  // Determine if we're on an auth page or a public page (no sidebar)
  const isAuthPage =
    ['/login', '/register'].includes(location.pathname) ||
    location.pathname.startsWith('/checkin') ||
    location.pathname === '/register-member';

  // Check authentication status on mount and whenever storage changes
  useEffect(() => {
    // Initialize auth header from stored token
    authService.initializeAuth();
    
    const checkAuth = () => {
      setIsAuthenticated(authService.isAuthenticated());
    };

    // Initial check
    checkAuth();
    setIsLoading(false);

    // Listen for storage changes (from other tabs/windows or login/logout)
    window.addEventListener('storage', checkAuth);

    return () => {
      window.removeEventListener('storage', checkAuth);
    };
  }, []);

  if (isLoading) {
    return (
      <div className="app-loading">
        <LoadingSpinner message="Initializing app..." />
      </div>
    );
  }

  return (
    <div className="app">
      <NotificationRenderer />
      {!isAuthPage && isAuthenticated && (
        <Sidebar 
          isAuthenticated={isAuthenticated} 
          onLogout={() => setIsAuthenticated(false)}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed(!isCollapsed)}
        />
      )}
      <main className={`app-main ${!isAuthPage && isAuthenticated ? 'with-sidebar' : ''} ${isCollapsed ? 'sidebar-collapsed' : ''}`}>
        <Routes>
            <Route 
              path="/login" 
              element={<Login onLoginSuccess={() => setIsAuthenticated(true)} />} 
            />
            <Route 
              path="/register" 
              element={<Login onLoginSuccess={() => setIsAuthenticated(true)} />} 
            />
            <Route
              path="/"
              element={
                isAuthenticated ? 
                  <Navigate to="/dashboard" replace /> : 
                  <Welcome />
              }
            />
            <Route
              path="/dashboard"
              element={<ProtectedRoute element={<Home />} />}
            />
            <Route
              path="/website"
              element={<ProtectedRoute element={<ChurchWebsiteAdmin />} />}
            />
            <Route
              path="/management/*"
              element={<ProtectedRoute element={<ChurchManagement />} />}
            />
            <Route
              path="/members"
              element={<Navigate to="/management/members" replace />}
            />
            <Route
              path="/services"
              element={<Navigate to="/management/services" replace />}
            />
            <Route
              path="/scanner"
              element={<Navigate to="/management/attendance" replace />}
            />
            <Route
              path="/reports"
              element={<Navigate to="/management/reports" replace />}
            />
            <Route
              path="/care"
              element={<ProtectedRoute element={<CareDashboard />} />}
            />
            <Route
              path="/invitations"
              element={<ProtectedRoute element={<InvitationCodesPage />} />}
            />
            <Route path="/checkin/member/:memberToken" element={<PublicCheckIn />} />
            <Route path="/checkin/:token" element={<PublicCheckIn />} />
            <Route path="/register-member" element={<PublicRegister />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    );
}

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
