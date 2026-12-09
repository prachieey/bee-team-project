// src/pages/VerifyEmail.jsx
// Handles single-use email verification links (?token=...) and resend fallback
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle, LoaderCircle, Mail, Wallet } from 'lucide-react';
import { resendVerification, verifyEmail } from '../services/authService';
import './Auth.css';

const GENERIC_RESEND_MESSAGE = 'If an account requires verification, a verification email will be sent.';

function VerifyEmail() {
  const [initialToken] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    return token ? token.trim() : '';
  });
  const attemptedRef = useRef(false);
  const [status, setStatus] = useState(() => (initialToken ? 'loading' : 'missing')); // 'loading' | 'success' | 'missing' | 'invalid' | 'error'
  const [message, setMessage] = useState(() => (
    initialToken ? '' : 'This verification link is missing its verification token.'
  ));
  const [email, setEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;

    if (window.location.search) {
      window.history.replaceState(
        window.history.state,
        document.title,
        `${window.location.pathname}${window.location.hash}`
      );
    }

    if (!initialToken) return;

    verifyEmail(initialToken)
      .then((res) => {
        setStatus('success');
        setMessage(res.data?.message || 'Email verified successfully. You can now log in.');
      })
      .catch((err) => {
        const code = err.response?.status;
        setStatus(code === 400 ? 'invalid' : 'error');
        if (!err.response) {
          setMessage('Unable to reach the server right now. Please check your connection and try again.');
        } else {
          setMessage(
            err.response?.data?.message ||
              'We could not verify this email right now. Please request a new verification link.'
          );
        }
      });
  }, [initialToken]);

  const handleResend = async (event) => {
    event.preventDefault();
    if (resending || !email.trim()) return;

    setResending(true);
    setResendMessage('');
    try {
      const res = await resendVerification(email.trim());
      setResendMessage(res.data?.message || GENERIC_RESEND_MESSAGE);
    } catch (err) {
      setResendMessage(err.response?.data?.message || GENERIC_RESEND_MESSAGE);
    } finally {
      setResending(false);
    }
  };

  const showErrorState = status === 'missing' || status === 'invalid' || status === 'error';

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header-center">
          <div className="auth-brand-badge">
            <Wallet size={16} />
            <span>SettleUp Finance</span>
          </div>
          <h1 className="auth-title">
            {status === 'loading' && 'Verifying your email'}
            {status === 'success' && 'Email verified!'}
            {showErrorState && 'Verification failed'}
          </h1>
          <p className="auth-subtitle">
            {status === 'loading' && 'Please wait a moment while we confirm your link.'}
            {status === 'success' && 'Your SettleUp account is active and ready to use.'}
            {showErrorState && 'This link may be expired, invalid, or already used.'}
          </p>
        </div>

        {status === 'loading' && (
          <div className="form-alert" role="status">
            <LoaderCircle size={16} className="spin" />
            <span>Verifying your email address…</span>
          </div>
        )}

        {status === 'success' && (
          <>
            <div className="form-alert success" role="status">
              <CheckCircle size={16} />
              <span>{message}</span>
            </div>

            <Link to="/login" className="btn-primary auth-submit-btn auth-cta-link">
              <span>Go to Login</span>
              <ArrowRight size={16} />
            </Link>
          </>
        )}

        {showErrorState && (
          <>
            <div className="form-alert error" role="alert">
              <AlertCircle size={16} />
              <span>{message}</span>
            </div>

            <form onSubmit={handleResend} noValidate>
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label htmlFor="verification-email">Request a new verification email</label>
                <div className="input-with-icon">
                  <span className="input-prefix"><Mail size={16} /></span>
                  <input
                    id="verification-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                className="btn-primary auth-submit-btn"
                disabled={resending || !email.trim()}
              >
                {resending ? 'Sending…' : 'Resend Verification Email'}
              </button>
            </form>

            {resendMessage && (
              <div className="form-alert" role="status" style={{ marginTop: '1rem' }}>
                <Mail size={16} />
                <span>{resendMessage}</span>
              </div>
            )}

            <p className="auth-footer">
              <Link to="/login" className="auth-link">Back to login</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default VerifyEmail;
