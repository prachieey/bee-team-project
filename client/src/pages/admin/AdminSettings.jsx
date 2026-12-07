// src/pages/admin/AdminSettings.jsx
// Admin Profile, RBAC Security Overview, and API Health Check

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import ConfirmModal from '../../components/ConfirmModal';
import { formatDate } from '../../utils/formatters';
import {
  ShieldCheck,
  Save,
  Copy,
  Check,
  KeyRound,
  Server,
  LogOut,
  CheckCircle2,
} from 'lucide-react';

function AdminSettings({ onToast }) {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [health, setHealth] = useState(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
  }, [user?.name]);

  useEffect(() => {
    api.get('/health')
      .then((res) => setHealth(res.data))
      .catch(() => setHealth({ success: false }));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      onToast?.('Name must be at least 2 characters.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await api.put('/auth/profile', { name: name.trim() });
      setUser(res.data.data);
      onToast?.('Administrator profile updated.', 'success');
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyId = () => {
    if (!user?._id) return;
    navigator.clipboard.writeText(user._id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
    onToast?.('Admin ID copied to clipboard.', 'info');
  };

  const handleLogout = async () => {
    await logout();
    onToast?.('Signed out of Admin Console.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <div className="admin-grid-2">
      <section className="admin-panel">
        <div className="admin-panel-header">
          <div>
            <h3 className="admin-panel-title">Administrator Profile</h3>
            <p className="admin-panel-subtitle">Manage your display name and inspect account metadata</p>
          </div>
          <span className="admin-pill role-admin">
            <ShieldCheck size={13} />
            <span>{user?.role || 'admin'}</span>
          </span>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-group">
            <label htmlFor="admin-name-input">Display Name</label>
            <input
              id="admin-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Administrator name"
            />
          </div>

          <div className="form-group">
            <label htmlFor="admin-email-input">Email Address</label>
            <input
              id="admin-email-input"
              type="email"
              value={user?.email || ''}
              readOnly
              disabled
              className="input-disabled"
            />
          </div>

          <div className="form-group">
            <label htmlFor="admin-id-input">Administrator ID</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="admin-id-input"
                type="text"
                value={user?._id || ''}
                readOnly
                disabled
                className="input-disabled"
                style={{ flex: 1 }}
              />
              <button type="button" className="btn-secondary btn-sm" onClick={handleCopyId}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="admin-detail-kv">
            <label>Member Since</label>
            <span>{formatDate(user?.createdAt)}</span>
          </div>

          <div>
            <button type="submit" className="btn-primary" disabled={saving}>
              <Save size={16} />
              <span>{saving ? 'Saving…' : 'Save Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="admin-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="admin-panel-header" style={{ marginBottom: 4 }}>
          <div>
            <h3 className="admin-panel-title">Security & System Status</h3>
            <p className="admin-panel-subtitle">Role-based access controls and live backend health</p>
          </div>
        </div>

        <div className="admin-mini-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <KeyRound size={18} color="var(--green-deep)" />
            <div>
              <span className="admin-cell-primary">JWT HTTP-Only Cookie + RBAC Guard</span>
              <span className="admin-cell-secondary">
                All `/api/admin/*` endpoints verify active status and `role === &apos;admin&apos;` server-side.
              </span>
            </div>
          </div>
          <span className="admin-pill status-active">Enforced</span>
        </div>

        <div className="admin-mini-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <CheckCircle2 size={18} color="var(--green-deep)" />
            <div>
              <span className="admin-cell-primary">Self-Protection & Escalation Guard</span>
              <span className="admin-cell-secondary">
                Public signup/profile endpoints strip role/status fields; self-demotion is blocked.
              </span>
            </div>
          </div>
          <span className="admin-pill status-active">Active</span>
        </div>

        <div className="admin-mini-item">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Server size={18} color="var(--ink)" />
            <div>
              <span className="admin-cell-primary">Backend API Health</span>
              <span className="admin-cell-secondary">
                {health?.success ? `Online (${formatDate(health.timestamp)})` : 'Checking…'}
              </span>
            </div>
          </div>
          <span className={`admin-pill ${health?.success ? 'status-active' : 'status-pending'}`}>
            {health?.success ? 'Healthy' : 'Unknown'}
          </span>
        </div>

        <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
          <button
            type="button"
            className="btn-danger"
            onClick={() => setShowLogoutModal(true)}
            style={{ width: '100%' }}
          >
            <LogOut size={16} />
            <span>Log out of Admin Session</span>
          </button>
        </div>
      </section>

      <ConfirmModal
        isOpen={showLogoutModal}
        title="Sign out of Admin Console?"
        message="This will clear your HTTP-only authentication cookie on this browser."
        confirmText="Log Out"
        cancelText="Stay Signed In"
        isDanger={false}
        onConfirm={handleLogout}
        onCancel={() => setShowLogoutModal(false)}
      />
    </div>
  );
}

export default AdminSettings;
