// src/services/api.js
// Axios instance with base URL, cookie credentials, and Bearer token fallback
// Demonstrates: Axios configuration, interceptors (Lecture 35-36)

import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'settleup_token';

export const setStoredToken = (token) => {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
};

export const getStoredToken = () => {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true, // Send HTTP-only cookies with every request
  headers: { 'Content-Type': 'application/json' },
});

const PUBLIC_AUTH_PATHS = ['/auth/signup', '/auth/login', '/auth/verify-email', '/auth/resend-verification'];

// Request interceptor: attach Bearer token to non-public requests so auth works across origins
api.interceptors.request.use((config) => {
  const url = config.url || '';
  const isPublicAuthRequest = PUBLIC_AUTH_PATHS.some((prefix) => url.startsWith(prefix));
  const token = getStoredToken();
  if (!isPublicAuthRequest && token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor: redirect to login on 401
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      setStoredToken(null);
      const path = window.location.pathname;
      if (path !== '/login' && path !== '/signup' && !path.startsWith('/verify-email')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
