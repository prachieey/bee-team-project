// src/context/AuthContext.jsx
// Global authentication state using React Context + useState
// Demonstrates: createContext, useContext, useState, Provider pattern (Lecture 48)

import { createContext, useContext, useState, useEffect } from 'react';
import { getMe, login as loginApi, signup as signupApi, logout as logoutApi } from '../services/authService';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [loginMode, setLoginMode] = useState('user');

  // On mount: verify if a valid session cookie exists
  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await getMe();
        setUser(res.data.user || res.data.data);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    checkSession();
  }, []);

  const login = async (email, password, mode = 'user') => {
    const res = await loginApi({ email, password });
    const loginUser = res.data.user || res.data.data;

    // Verify authoritative user role from the backend session
    let verifiedUser = loginUser;
    try {
      const meRes = await getMe();
      verifiedUser = meRes.data.user || meRes.data.data || loginUser;
    } catch {
      verifiedUser = loginUser;
    }

    if (mode === 'admin' && verifiedUser?.role !== 'admin') {
      // Clear issued cookie immediately and deny access without setting user state
      try {
        await logoutApi();
      } catch {
        // Ignore cleanup errors
      }
      setUser(null);
      const err = new Error('Access denied. Administrator privileges are required for Admin Login.');
      err.isAdminUnauthorized = true;
      throw err;
    }

    setLoginMode(mode);
    setUser(verifiedUser);
    return verifiedUser;
  };

  const signup = async (name, email, password, confirmPassword) => {
    const res = await signupApi({ name, email, password, confirmPassword: confirmPassword || password });
    const userData = res.data.user || res.data.data;
    setUser(userData);
    return userData;
  };


  const logout = async () => {
    try {
      await logoutApi();
    } catch {
      // Clear state regardless of server response
    } finally {
      setLoginMode('user');
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isAdmin: user?.role === 'admin', loginMode, setUser, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
