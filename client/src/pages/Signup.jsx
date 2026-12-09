// src/pages/Signup.jsx
// User Registration Page with email verification flow and inline validation
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { resendVerification } from '../services/authService';
import { User, Mail, Lock, Eye, EyeOff, Wallet, ArrowRight, AlertCircle, CheckCircle } from 'lucide-react';
import './Auth.css';

function Signup({ onToast }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [unverifiedExistingEmail, setUnverifiedExistingEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resending, setResending] = useState(false);

  const { signup } = useAuth();

  const validate = () => {
    setError('');
    setUnverifiedExistingEmail('');
    if (!name.trim() || name.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return false;
    }
    if (!email.trim()) {
      setError('Email address is required.');
      return false;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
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
    if (loading || !validate()) return;

    setLoading(true);
    setError('');
    setUnverifiedExistingEmail('');
    setResendMessage('');
    try {
      const normalizedEmail = email.trim();
      const responseData = await signup(name.trim(), normalizedEmail, password, confirmPassword);
      const createdEmail = responseData.user?.email || normalizedEmail;
      setPendingEmail(createdEmail);
      onToast?.('Verification email sent! Please check your inbox.', 'success');
    } catch (err) {
      const data = err.response?.data;
      const msg = data?.message || 'Signup failed. Please try again.';
      setError(msg);
      if (err.response?.status === 409 && data?.code === 'EMAIL_EXISTS_UNVERIFIED') {
        setUnverifiedExistingEmail(email.trim());
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async (targetEmail = pendingEmail) => {
    const cleanEmail = (targetEmail || '').trim();
    if (!cleanEmail || resending) return;

    setResending(true);
    setResendMessage('');
    try {
      const res = await resendVerification(cleanEmail);
      const msg = res.data?.message || 'If an account requires verification, a verification email will be sent.';
      setResendMessage(msg);
      onToast?.('Verification email requested. Please check your inbox.', 'success');
    } catch (err) {
      setResendMessage(
        err.response?.data?.message || 'If an account requires verification, a verification email will be sent.'
      );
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
            <h1 className="auth-title">Check your email</h1>
            <p className="auth-subtitle">
              We&rsquo;ve sent a verification link to complete your SettleUp registration.
            </p>
          </div>

          <div className="form-alert success" role="status">
            <CheckCircle size={16} />
            <div>
              <strong>Verification email sent to {pendingEmail}</strong>
              <div style={{ marginTop: '4px' }}>
                Click the verification link in your email to activate your account before logging in.
              </div>
            </div>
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
            onClick={() => handleResend(pendingEmail)}
            disabled={resending}
          >
            {resending ? 'Sending verification email…' : 'Resend Verification Email'}
          </button>

          <p className="auth-helper-note">
            Didn&rsquo;t see it? Check your spam or promotions folder—the link expires in 24 hours.
          </p>

          <p className="auth-footer">
            Already verified?{' '}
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
          <div className="form-alert error" role="alert">
            <AlertCircle size={16} />
            <div>
              <span>{error}</span>
              {unverifiedExistingEmail && (
                <div>
                  <button
                    type="button"
                    className="auth-link auth-inline-btn"
                    onClick={() => handleResend(unverifiedExistingEmail)}
                    disabled={resending}
                  >
                    {resending ? 'Sending…' : 'Resend verification email'}
                  </button>
                </div>
              )}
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
                disabled={loading}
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
                disabled={loading}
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
                disabled={loading}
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
                disabled={loading}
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
