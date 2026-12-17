/**
 * ============================================================================
 * CROWDFUNDING APPLICATION — CLIENT ROUTING & SHELL
 * ============================================================================
 * Handles responsive layout framing, session synchronization, protected route
 * guards for both users and platform administrators, and theme initialization.
 * ============================================================================
 */

import { useState, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import IndexPage from './components/IndexPage.jsx';
import CreateProgramme from './pages/CreateProgramme.jsx';
import QueryForm from './pages/QueryForm.jsx';
import Login from './pages/Login.jsx';
import AdminLogin from './pages/AdminLogin.jsx';
import Dashboard from './pages/Dashboard.jsx';
import DonationForm from './pages/DonationForm.jsx';
import DonationHistory from './pages/DonationHistory.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import { getAuthUser, getAdminUser } from './utils/auth.js';
import { initTheme } from './utils/theme.js';
import './App.css';
import './theme.css';

function ProtectedRoute({ children }) {
  const location = useLocation();
  const user = getAuthUser();

  if (!user) {
    return <Navigate to="/user-login" replace state={{ from: location.pathname }} />;
  }

  return children;
}

/**
 * Route guard for administrator portal views.
 * Redirects non-admin visitors to /admin-login.
 */
function AdminProtectedRoute({ children }) {
  const admin = getAdminUser();
  if (!admin) {
    return <Navigate to="/admin-login" replace />;
  }
  return children;
}

/**
 * Shell layout manager: Handles responsive navigation layout and route declarations
 */
function AppContent() {
  const location = useLocation();
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(getAuthUser()));

  useEffect(() => {
    initTheme();
    const handleAuthSync = () => setIsAuthenticated(Boolean(getAuthUser()));

    window.addEventListener('authChange', handleAuthSync);
    window.addEventListener('storage', handleAuthSync);
    return () => {
      window.removeEventListener('authChange', handleAuthSync);
      window.removeEventListener('storage', handleAuthSync);
    };
  }, []);

  const isAuthRoute = ['/user-login', '/login', '/signup', '/register', '/admin-login', '/admin/login'].includes(location.pathname);
  const isAdminDashboard = location.pathname === '/admin' || (location.pathname.startsWith('/admin/') && location.pathname !== '/admin-login' && location.pathname !== '/admin/login');
  const showVerticalNav = isAuthenticated && !isAuthRoute && !isAdminDashboard;

  return (
    <div className={`mainPage ${showVerticalNav ? 'has-vertical-nav' : 'is-logged-out'} ${isAdminDashboard ? 'is-admin-fullscreen' : ''}`}>
      {!isAdminDashboard && <Navbar />}

      <div className="main-content-layout">

      <Routes>
        {/* Auth routes */}
        <Route path="/user-login" element={<Login />} />
        <Route path="/login" element={<Navigate to="/user-login" replace />} />
        <Route path="/signup" element={<Login initialSignUp={true} />} />
        <Route path="/register" element={<Login initialSignUp={true} />} />
        <Route path="/admin-login" element={<AdminLogin />} />
        <Route path="/admin/login" element={<Navigate to="/admin-login" replace />} />

        {/* Protected application routes */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <IndexPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/create-programme"
          element={
            <ProtectedRoute>
              <CreateProgramme />
            </ProtectedRoute>
          }
        />
        <Route
          path="/query-form"
          element={
            <ProtectedRoute>
              <QueryForm />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/donate"
          element={
            <ProtectedRoute>
              <DonationForm />
            </ProtectedRoute>
          }
        />
        <Route
          path="/donation-history"
          element={
            <ProtectedRoute>
              <DonationHistory />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-donations"
          element={
            <ProtectedRoute>
              <DonationHistory />
            </ProtectedRoute>
          }
        />
        <Route
          path="/about"
          element={
            <ProtectedRoute>
              <Navigate to="/#about" replace />
            </ProtectedRoute>
          }
        />

        {/* Admin route — full-page, no sidebar/footer */}
        <Route
          path="/admin"
          element={
            <AdminProtectedRoute>
              <AdminDashboard />
            </AdminProtectedRoute>
          }
        />

        {/* Fallback to login */}
        <Route path="*" element={<Navigate to="/user-login" replace />} />
      </Routes>

      {isAuthenticated && !isAuthRoute && !isAdminDashboard && <Footer />}
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
