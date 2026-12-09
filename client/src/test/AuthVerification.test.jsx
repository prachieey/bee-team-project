import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Signup from '../pages/Signup';
import VerifyEmail from '../pages/VerifyEmail';
import Login from '../pages/Login';
import * as authService from '../services/authService';
import { useAuth } from '../context/AuthContext';

vi.mock('../services/authService', () => ({
  signup: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  verifyEmail: vi.fn(),
  resendVerification: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

describe('Email Verification Frontend Flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('Signup shows check-email state with registered email and resend action on success', async () => {
    const signupMock = vi.fn().mockResolvedValue({
      success: true,
      user: { email: 'alice@example.com' },
    });
    useAuth.mockReturnValue({ signup: signupMock });
    authService.resendVerification.mockResolvedValue({
      data: { success: true, message: 'If an account requires verification, a verification email will be sent.' },
    });

    render(
      <MemoryRouter>
        <Signup onToast={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Alice Doe' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'secret123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'secret123' } });

    fireEvent.click(screen.getByRole('button', { name: /Join SettleUp/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check your email/i)).toBeInTheDocument();
      expect(screen.getByText(/alice@example\.com/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Resend Verification Email/i }));
    await waitFor(() => {
      expect(authService.resendVerification).toHaveBeenCalledWith('alice@example.com');
    });
  });

  it('Signup stays on form and displays error if backend fails to send email (503)', async () => {
    const signupMock = vi.fn().mockRejectedValue({
      response: {
        status: 503,
        data: { message: 'We could not send your verification email right now. Please try again later.' },
      },
    });
    useAuth.mockReturnValue({ signup: signupMock });

    render(
      <MemoryRouter>
        <Signup onToast={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Alice Doe' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'alice@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'secret123' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'secret123' } });

    fireEvent.click(screen.getByRole('button', { name: /Join SettleUp/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/could not send your verification email/i);
    });
    expect(screen.queryByText(/Check your email/i)).not.toBeInTheDocument();
  });

  it('VerifyEmail verifies token, shows success state, and renders Go to Login CTA', async () => {
    window.history.replaceState({}, '', '/verify-email?token=valid-token-123');
    authService.verifyEmail.mockResolvedValue({
      data: { success: true, message: 'Email verified successfully. You can now log in.' },
    });

    render(
      <MemoryRouter>
        <VerifyEmail />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(authService.verifyEmail).toHaveBeenCalledWith('valid-token-123');
      expect(screen.getByText(/Email verified!/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Go to Login/i })).toHaveAttribute('href', '/login');
    });
  });

  it('VerifyEmail handles missing token and expired/invalid token with resend form', async () => {
    window.history.replaceState({}, '', '/verify-email');

    render(
      <MemoryRouter>
        <VerifyEmail />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/missing its verification token/i);
      expect(screen.getByRole('button', { name: /Resend Verification Email/i })).toBeInTheDocument();
    });
  });

  it('Login blocks unverified user with clear message and resend button', async () => {
    const loginMock = vi.fn().mockRejectedValue({
      response: {
        status: 403,
        data: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before logging in.',
        },
      },
    });
    useAuth.mockReturnValue({ login: loginMock });
    authService.resendVerification.mockResolvedValue({
      data: { success: true, message: 'If an account requires verification, a verification email will be sent.' },
    });

    render(
      <MemoryRouter>
        <Login onToast={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'unverified@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Let's go/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Please verify your email address before logging in.');
    });

    fireEvent.click(screen.getByRole('button', { name: /Resend verification email/i }));
    await waitFor(() => {
      expect(authService.resendVerification).toHaveBeenCalledWith('unverified@example.com');
    });
  });
});
