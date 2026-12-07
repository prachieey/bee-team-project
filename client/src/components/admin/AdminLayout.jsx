// src/components/admin/AdminLayout.jsx
// SaaS Admin Shell with collapsible/mobile sidebar, clean top header with admin profile, and main workspace
import { useState } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard,
  Users2,
  FolderKanban,
  ReceiptText,
  Scale,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  ArrowLeft,
  Wallet,
} from 'lucide-react';
import './AdminLayout.css';

const NAV_ITEMS = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', icon: Users2 },
  { to: '/admin/groups', label: 'Groups', icon: FolderKanban },
  { to: '/admin/expenses', label: 'Expenses', icon: ReceiptText },
  { to: '/admin/settlements', label: 'Settlements', icon: Scale },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

const PAGE_TITLES = {
  '/admin': { title: 'Platform Overview', subtitle: 'Real-time health, volume, and settlement metrics across SettleUp' },
  '/admin/users': { title: 'User Management', subtitle: 'Manage registered accounts, roles, and access status' },
  '/admin/groups': { title: 'Groups Management', subtitle: 'Inspect shared expense groups, members, and balances' },
  '/admin/expenses': { title: 'Expense Management', subtitle: 'Audit group expenses and personal transactions across the platform' },
  '/admin/settlements': { title: 'Settlements Management', subtitle: 'Track pending repayments and completed settlement payments' },
  '/admin/analytics': { title: 'Platform Analytics', subtitle: 'Visual trends for registrations, groups, and spending activity' },
  '/admin/settings': { title: 'Admin Settings', subtitle: 'Administrator profile, role security, and session management' },
};

function AdminLayout({ children, onToast }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const meta = PAGE_TITLES[location.pathname] || PAGE_TITLES['/admin'];

  const getInitials = (name = 'Admin') => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const handleLogout = async () => {
    await logout();
    onToast?.('Logged out of Admin Console.', 'info');
    navigate('/login', { replace: true });
  };

  return (
    <div className="admin-shell">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="admin-sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside className={`admin-sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Admin Navigation">
        <div className="admin-sidebar-top">
          <Link to="/admin" className="admin-brand" onClick={() => setSidebarOpen(false)}>
            <div className="admin-brand-icon">
              <Wallet size={18} />
            </div>
            <div className="admin-brand-text">
              <span className="admin-brand-name">
                Settle<span>Up</span>
              </span>
              <span className="admin-brand-badge">Admin</span>
            </div>
          </Link>

          <button
            className="admin-sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="admin-nav-section-label">Console</div>
        <nav className="admin-nav">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `admin-nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setSidebarOpen(false)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <Link to="/" className="admin-switch-app-btn" onClick={() => setSidebarOpen(false)}>
            <ArrowLeft size={16} />
            <span>Back to User App</span>
          </Link>

          <button type="button" className="admin-sidebar-logout" onClick={handleLogout}>
            <LogOut size={16} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="admin-main-area">
        {/* Top Admin Header */}
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              className="admin-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <div className="admin-topbar-titles">
              <h1 className="admin-topbar-title">{meta.title}</h1>
              <p className="admin-topbar-subtitle">{meta.subtitle}</p>
            </div>
          </div>

          <div className="admin-topbar-right">
            <span className="admin-role-pill">
              <ShieldCheck size={14} />
              <span>Administrator</span>
            </span>

            <Link to="/admin/settings" className="admin-profile-chip" title="Admin Settings">
              <div className="admin-avatar-sm">{getInitials(user?.name)}</div>
              <div className="admin-profile-meta">
                <span className="admin-profile-name">{user?.name}</span>
                <span className="admin-profile-email">{user?.email}</span>
              </div>
            </Link>
          </div>
        </header>

        <div className="admin-workspace">{children}</div>
      </div>
    </div>
  );
}

export default AdminLayout;
