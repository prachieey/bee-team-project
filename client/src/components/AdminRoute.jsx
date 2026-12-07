// src/components/AdminRoute.jsx
// Role-based frontend route guard for /admin/* routes.
// Note: Backend routes enforce independent JWT + requireAdmin verification.

import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from './LoadingSpinner';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingSpinner fullPage />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role !== 'admin') {
    return (
      <div className="container" style={{ maxWidth: '580px', paddingTop: '5rem' }}>
        <div className="section-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <div
            style={{
              width: 56,
              height: 56,
              margin: '0 auto 1rem',
              borderRadius: '50%',
              background: 'var(--pink-tint)',
              color: 'var(--red-deep)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldAlert size={26} />
          </div>
          <h2 style={{ margin: '0 0 0.5rem' }}>Administrator Access Required</h2>
          <p className="text-muted" style={{ margin: '0 0 1.5rem' }}>
            Your account does not have administrator privileges to view the SettleUp Admin Console.
          </p>
          <Link to="/" className="btn-primary btn-sm">
            <ArrowLeft size={15} />
            <span>Back to Dashboard</span>
          </Link>
        </div>
      </div>
    );
  }

  return children;
}

export default AdminRoute;
