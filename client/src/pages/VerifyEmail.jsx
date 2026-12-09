import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle, LoaderCircle, Mail, Wallet } from 'lucide-react';
import { resendVerification, verifyEmail } from '../services/authService';
import './Auth.css';

const GENERIC_RESEND_MESSAGE = 'If an account matches this email, a verification message will be sent.';

function VerifyEmail() {
  const attemptedRef = useRef(false);
  const [status, setStatus] = useState('loading');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    window.history.replaceState(window.history.state, document.title, `${window.location.pathname}${window.location.hash}`);

    if (!token || !token.trim()) {
      setStatus('missing');
      setMessage('This verification link is missing its token.');
      return;
    }

    verifyEmail(token.trim())
      .then((res) => {
        setStatus('success');
        setMessage(res.data?.message || 'Your email has been verified successfully.');
      })
      .catch((err) => {
        const code = err.response?.status;
        setStatus(code === 400 ? 'invalid' : 'error');
        setMessage(
          err.response?.data?.message ||
            'We could not verify this email right now. Please try again or request a new link.'
        );
      });
  }, []);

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

  const showResend = status === 'missing' || status === 'invalid' || status === 'error';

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
            {status === 'success' && 'Email verified'}
            {showResend && 'Verification link unavailable'}
          </h1>
        </div>

        {status === 'loading' && (
          <div className="form-alert" role="status">
            <LoaderCircle size={16} className="spin" />
            <span>Checking your verification link…</span>
          </div>
        )}

        {status === 'success' && (
          <div className="form-alert" role="status">
            <CheckCircle size={16} />
            <span>{message} You can now log in.</span>
          </div>
        )}

        {showResend && (
          <>
            <div className="form-alert error" role="alert">
              <AlertCircle size={16} />
              <span>{message}</span>
            </div>

            <form onSubmit={handleResend} noValidate>
              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label htmlFor="verification-email">Email address</label>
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

              <button type="submit" className="btn-primary auth-submit-btn" disabled={resending || !email.trim()}>
                {resending ? 'Sending…' : 'Request a new link'}
              </button>
            </form>

            {resendMessage && (
              <div className="form-alert" role="status">
                <Mail size={16} />
                <span>{resendMessage}</span>
              </div>
            )}
          </>
        )}

        {status !== 'loading' && (
          <p className="auth-footer">
            <Link to="/login" className="auth-link">Back to login</Link>
          </p>
        )}
      </div>
    </div>
  );
}

export default VerifyEmail;
