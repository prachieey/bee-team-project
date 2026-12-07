// src/pages/Login.jsx
// Unified User & Admin Login Page using existing JWT HTTP-only cookie authentication
import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Wallet,
  ShieldCheck,
  User,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import './Auth.css';

function Login({ onToast }) {
  const location = useLocation();
  const fromPath = location.state?.from?.pathname || '';
  const initialMode = fromPath.startsWith('/admin') ? 'admin' : 'user';

  const [loginMode, setLoginMode] = useState(initialMode); // 'user' | 'admin'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const isAdminMode = loginMode === 'admin';

  const handleModeSwitch = (nextMode) => {
    if (nextMode === loginMode) return;
    setLoginMode(nextMode);
    setError('');
  };

  const validate = () => {
    setError('');
    if (!email.trim()) {
      setError('Email address is required.');
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError('Please enter a valid email address.');
      return false;
    }
    if (!password) {
      setError('Password is required.');
      return false;
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setError('');
    try {
      const userData = await login(email.trim(), password, loginMode);

      if (isAdminMode) {
        onToast?.('Administrator verified. Welcome to the Admin Console.', 'success');
        const adminTarget = fromPath.startsWith('/admin') ? fromPath : '/admin';
        navigate(adminTarget, { replace: true });
      } else {
        onToast?.('Welcome back! Successfully logged in.', 'success');
        const userTarget = fromPath && !fromPath.startsWith('/admin') ? fromPath : '/';
        navigate(userTarget, { replace: true });
      }

      return userData;
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        err.message ||
        'Login failed. Please check your credentials.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className={`auth-card ${isAdminMode ? 'auth-card-admin' : ''}`}>
        {/* Brand Header */}
        <div className="auth-header-center">
          <div className={`auth-brand-badge ${isAdminMode ? 'admin-badge' : ''}`}>
            {isAdminMode ? <ShieldCheck size={16} /> : <Wallet size={16} />}
            <span>{isAdminMode ? 'SettleUp Admin Console' : 'SettleUp Finance'}</span>
          </div>
          <h1 className="auth-title">
            {isAdminMode ? 'Administrator sign in' : 'Good to see you again'}
          </h1>
          <p className="auth-subtitle">
            {isAdminMode
              ? 'Sign in with an authorized administrator account.'
              : 'Your money diary is waiting.'}
          </p>
        </div>

        {/* User Login / Admin Login Toggle */}
        <div className="auth-role-toggle" role="tablist" aria-label="Login account type">
          <button
            type="button"
            role="tab"
            aria-selected={!isAdminMode}
            className={`auth-role-tab ${!isAdminMode ? 'active' : ''}`}
            onClick={() => handleModeSwitch('user')}
          >
            <User size={15} />
            <span>User Login</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isAdminMode}
            className={`auth-role-tab ${isAdminMode ? 'active' : ''}`}
            onClick={() => handleModeSwitch('admin')}
          >
            <ShieldCheck size={15} />
            <span>Admin Login</span>
          </button>
        </div>

        {error && (
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* Email Address */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="login-email">
              {isAdminMode ? 'Administrator Email' : 'Email Address'}
            </label>
            <div className="input-with-icon">
              <span className="input-prefix">
                <Mail size={16} />
              </span>
              <input
                id="login-email"
                type="email"
                placeholder={isAdminMode ? 'admin@settleup.app' : 'name@example.com'}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                autoFocus
              />
            </div>
          </div>

          {/* Password with Visibility Toggle */}
          <div className="form-group" style={{ marginBottom: '1.75rem' }}>
            <div className="password-label-row">
              <label htmlFor="login-password">Password</label>
              <button
                type="button"
                className="btn-password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{showPassword ? 'Hide' : 'Show'}</span>
              </button>
            </div>
            <div className="input-with-icon">
              <span className="input-prefix">
                <Lock size={16} />
              </span>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary auth-submit-btn"
            disabled={loading}
          >
            {loading ? (
              <span>{isAdminMode ? 'Verifying Admin…' : 'Authenticating…'}</span>
            ) : (
              <>
                <span>{isAdminMode ? 'Sign in as Admin' : "Let's go"}</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        {isAdminMode && (
          <p className="auth-admin-note">
            Role privileges are verified with the backend before granting Admin Console access.
          </p>
        )}

        <p className="auth-footer">
          New here?{' '}
          <Link to="/signup" className="auth-link">
            Join SettleUp
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Login;
