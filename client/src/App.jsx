// src/App.jsx
// SettleUp React Application Entry Point
// Demonstrates: React Router, AuthProvider, protected routes, layout composition (Lecture 48)

import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import AdminLayout from './components/admin/AdminLayout';
import Navbar from './components/Navbar';
import Toast from './components/Toast';

import Login from './pages/Login';
import Signup from './pages/Signup';
import VerifyEmail from './pages/VerifyEmail';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Groups from './pages/Groups';
import GroupDetails from './pages/GroupDetails';
import Settlement from './pages/Settlement';
import FinancialInsights from './pages/FinancialInsights';
import Profile from './pages/Profile';
import NotFound from './pages/NotFound';

import AdminOverview from './pages/admin/AdminOverview';
import AdminUsers from './pages/admin/AdminUsers';
import AdminGroups from './pages/admin/AdminGroups';
import AdminExpenses from './pages/admin/AdminExpenses';
import AdminSettlements from './pages/admin/AdminSettlements';
import AdminAnalytics from './pages/admin/AdminAnalytics';
import AdminSettings from './pages/admin/AdminSettings';

function AppContent() {
  const { user, loginMode } = useAuth();
  const location = useLocation();
  const [toast, setToast] = useState(null);
  const isAdminRoute = location.pathname.startsWith('/admin');

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
  };

  const hideToast = () => {
    setToast(null);
  };

  const renderAdminPage = (PageComponent) => (
    <AdminRoute>
      <AdminLayout onToast={showToast}>
        <PageComponent onToast={showToast} />
      </AdminLayout>
    </AdminRoute>
  );

  return (
    <div className="app-layout">
      {user && !isAdminRoute && <Navbar onToast={showToast} />}

      <main className="app-main">
        <Routes>
          {/* Public Routes */}
          <Route
            path="/login"
            element={
              user ? (
                <Navigate
                  to={
                    location.state?.from?.pathname ||
                    (loginMode === 'admin' && user.role === 'admin' ? '/admin' : '/')
                  }
                  replace
                />
              ) : (
                <Login onToast={showToast} />
              )
            }
          />
          <Route
            path="/signup"
            element={user ? <Navigate to="/" replace /> : <Signup onToast={showToast} />}
          />
          <Route path="/verify-email" element={<VerifyEmail />} />

          {/* Protected User Routes */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/transactions"
            element={
              <ProtectedRoute>
                <Transactions onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/groups"
            element={
              <ProtectedRoute>
                <Groups onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/groups/:id"
            element={
              <ProtectedRoute>
                <GroupDetails onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/groups/:id/settlement"
            element={
              <ProtectedRoute>
                <Settlement onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settlement"
            element={
              <ProtectedRoute>
                <Settlement onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/insights"
            element={
              <ProtectedRoute>
                <FinancialInsights onToast={showToast} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile onToast={showToast} />
              </ProtectedRoute>
            }
          />

          {/* Protected Admin Routes */}
          <Route path="/admin" element={renderAdminPage(AdminOverview)} />
          <Route path="/admin/users" element={renderAdminPage(AdminUsers)} />
          <Route path="/admin/groups" element={renderAdminPage(AdminGroups)} />
          <Route path="/admin/expenses" element={renderAdminPage(AdminExpenses)} />
          <Route path="/admin/settlements" element={renderAdminPage(AdminSettlements)} />
          <Route path="/admin/analytics" element={renderAdminPage(AdminAnalytics)} />
          <Route path="/admin/settings" element={renderAdminPage(AdminSettings)} />

          {/* 404 Catch-All */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>

      {/* Global Toast */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={hideToast}
        />
      )}
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
