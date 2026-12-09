// src/pages/Login.jsx
// Unified User & Admin Login Page using existing JWT HTTP-only cookie authentication
import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resendVerification } from '../services/authService';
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
  const [showVerificationResend, setShowVerificationResend] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [resending, setResending] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const isAdminMode = loginMode === 'admin';

  const handleModeSwitch = (nextMode) => {
    if (nextMode === loginMode) return;
    setLoginMode(nextMode);
    setError('');
    setShowVerificationResend(false);
    setResendMessage('');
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
    setShowVerificationResend(false);
    setResendMessage('');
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
      const responseData = err.response?.data;
      const responseMessage = responseData?.message;
      const isUnverifiedEmailError =
        err.response?.status === 403 &&
        (responseData?.code === 'EMAIL_NOT_VERIFIED' ||
          responseMessage === 'Please verify your email address before logging in.');
      const msg = isUnverifiedEmailError
        ? 'Please verify your email address before logging in.'
        : responseMessage ||
          err.message ||
          'Login failed. Please check your credentials.';
      setError(msg);
      setShowVerificationResend(isUnverifiedEmailError);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || resending) return;

    setResending(true);
    setResendMessage('');

    try {
      const res = await resendVerification(normalizedEmail);
      setResendMessage(
        res.data?.message ||
          'If an account requires verification, a verification email will be sent.'
      );
    } catch {
      setResendMessage(
        'Unable to request a verification email right now. Please try again later.'
      );
    } finally {
      setResending(false);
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

        {showVerificationResend && (
          <div className="form-alert" role="status">
            <Mail size={16} />
            <div>
              <p style={{ margin: 0 }}>Didn&rsquo;t receive your verification email or did your link expire?</p>
              <button
                type="button"
                className="auth-link auth-inline-btn"
                onClick={handleResendVerification}
                disabled={resending}
                style={{ cursor: resending ? 'wait' : 'pointer' }}
              >
                {resending ? 'Sending…' : 'Resend verification email'}
              </button>
            </div>
          </div>
        )}

        {resendMessage && (
          <div className="form-alert" role="status">
            <Mail size={16} />
            <span>{resendMessage}</span>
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
