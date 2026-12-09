// src/pages/Signup.jsx
// User Registration Page with password verification and inline validation
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resendVerification } from '../services/authService';
import { User, Mail, Lock, Eye, EyeOff, Wallet, ArrowRight, AlertCircle } from 'lucide-react';
import './Auth.css';

function Signup({ onToast }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resending, setResending] = useState(false);

  const { signup } = useAuth();

  const validate = () => {
    setError('');
    if (!name.trim()) {
      setError('Full name is required.');
      return false;
    }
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
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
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
      const responseData = await signup(name.trim(), email.trim(), password, confirmPassword);
      const createdEmail = responseData.user?.email || email.trim();
      setPendingEmail(createdEmail);
      setResendMessage('');
      onToast?.('Account created. Please verify your email before logging in.', 'success');
    } catch (err) {
      const msg = err.response?.data?.message || 'Signup failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!pendingEmail || resending) return;

    setResending(true);
    setResendMessage('');
    try {
      const res = await resendVerification(pendingEmail);
      setResendMessage(res.data?.message || 'If an account matches this email, a verification message will be sent.');
    } catch (err) {
      setResendMessage(err.response?.data?.message || 'If an account matches this email, a verification message will be sent.');
    } finally {
      setResending(false);
    }
  };

  if (pendingEmail) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-header-center">
            <div className="auth-brand-badge">
              <Wallet size={16} />
              <span>SettleUp Finance</span>
            </div>
            <h1 className="auth-title">Verify your email</h1>
            <p className="auth-subtitle">
              Your account was created. Verify your email before logging in.
            </p>
          </div>

          <div className="form-alert" role="status">
            <Mail size={16} />
            <span>Verification instructions are associated with {pendingEmail}.</span>
          </div>

          {resendMessage && (
            <div className="form-alert" role="status">
              <Mail size={16} />
              <span>{resendMessage}</span>
            </div>
          )}

          <button
            type="button"
            className="btn-primary auth-submit-btn"
            onClick={handleResend}
            disabled={resending}
          >
            {resending ? 'Sending…' : 'Resend verification email'}
          </button>

          <p className="auth-footer">
            <Link to="/login" className="auth-link">Back to login</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        {/* Brand Header */}
        <div className="auth-header-center">
          <div className="auth-brand-badge">
            <Wallet size={16} />
            <span>SettleUp Finance</span>
          </div>
          <h1 className="auth-title">Make money feel simpler</h1>
          <p className="auth-subtitle">
            A softer way to track your own, together.
          </p>
        </div>

        {error && (
          <div className="form-alert error">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {/* Full Name */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="signup-name">Full Name</label>
            <div className="input-with-icon">
              <span className="input-prefix">
                <User size={16} />
              </span>
              <input
                id="signup-name"
                type="text"
                placeholder="e.g. Prachi Sharma"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                autoFocus
              />
            </div>
          </div>

          {/* Email Address */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <label htmlFor="signup-email">Email Address</label>
            <div className="input-with-icon">
              <span className="input-prefix">
                <Mail size={16} />
              </span>
              <input
                id="signup-email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
          </div>

          {/* Password */}
          <div className="form-group" style={{ marginBottom: '1.25rem' }}>
            <div className="password-label-row">
              <label htmlFor="signup-password">Password (min. 6 characters)</label>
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
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>

          {/* Confirm Password */}
          <div className="form-group" style={{ marginBottom: '1.75rem' }}>
            <label htmlFor="signup-confirm-password">Confirm Password</label>
            <div className="input-with-icon">
              <span className="input-prefix">
                <Lock size={16} />
              </span>
              <input
                id="signup-confirm-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn-primary auth-submit-btn"
            disabled={loading}
          >
            {loading ? (
              <span>Creating account…</span>
            ) : (
              <>
                <span>Join SettleUp</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        <p className="auth-footer">
          Already with us?{' '}
          <Link to="/login" className="auth-link">
            Good to see you again
          </Link>
        </p>
      </div>
    </div>
  );
}

export default Signup;
