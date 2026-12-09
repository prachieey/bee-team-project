// src/pages/admin/AdminUsers.jsx
// User Management: search, role/status filtering, pagination, detail modal, activate/deactivate & role actions

import { useState, useEffect, useCallback } from 'react';
import {
  getAdminUsers,
  getAdminUserById,
  updateAdminUserStatus,
  updateAdminUserRole,
  getFlaggedAdminUsers,
  flagAdminUser,
  resolveAdminUserFlag,
} from '../../services/adminService';
import { useAuth } from '../../context/AuthContext';
import AdminPagination from '../../components/admin/AdminPagination';
import ConfirmModal from '../../components/ConfirmModal';
import LoadingSpinner from '../../components/LoadingSpinner';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Search,
  Eye,
  UserCheck,
  UserX,
  Flag,
  Shield,
  Users2,
  X,
  RotateCw,
} from 'lucide-react';

function AdminUsers({ onToast }) {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Query state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [userView, setUserView] = useState('all');

  // Moderation list state
  const [flaggedUsers, setFlaggedUsers] = useState([]);
  const [flaggedPagination, setFlaggedPagination] = useState(null);
  const [flaggedLoading, setFlaggedLoading] = useState(false);
  const [flaggedError, setFlaggedError] = useState('');
  const [flaggedSearch, setFlaggedSearch] = useState('');
  const [flaggedPage, setFlaggedPage] = useState(1);

  // Detail modal state
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);

  // Confirmation modal state
  const [confirmAction, setConfirmAction] = useState(null);
  const [flagTarget, setFlagTarget] = useState(null);
  const [flagReason, setFlagReason] = useState('');
  const [flagFormError, setFlagFormError] = useState('');
  const [flagSubmitting, setFlagSubmitting] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await getAdminUsers({
        search,
        role: roleFilter,
        status: statusFilter,
        sortBy,
        sortOrder,
        page,
        limit: 10,
      });
      setUsers(res.data.data || []);
      setPagination(res.data.pagination || null);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load users.';
      setError(msg);
      onToast?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, statusFilter, sortBy, sortOrder, page, onToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchUsers();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchUsers]);

  const fetchFlaggedUsers = useCallback(async () => {
    try {
      setFlaggedLoading(true);
      setFlaggedError('');
      const res = await getFlaggedAdminUsers({
        search: flaggedSearch,
        page: flaggedPage,
        limit: 10,
      });
      setFlaggedUsers(res.data.data || []);
      setFlaggedPagination(res.data.pagination || null);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load flagged users.';
      setFlaggedError(msg);
      onToast?.(msg, 'error');
    } finally {
      setFlaggedLoading(false);
    }
  }, [flaggedSearch, flaggedPage, onToast]);

  useEffect(() => {
    if (userView !== 'flagged') return undefined;
    const timer = setTimeout(() => {
      fetchFlaggedUsers();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchFlaggedUsers, userView]);

  const handleOpenDetail = async (userId) => {
    try {
      setDetailLoading(true);
      setSelectedDetail({ loading: true });
      const res = await getAdminUserById(userId);
      setSelectedDetail(res.data.data);
    } catch (err) {
      setSelectedDetail(null);
      onToast?.(err.response?.data?.message || 'Failed to load user details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const openFlagForm = (user) => {
    setFlagTarget(user);
    setFlagReason('');
    setFlagFormError('');
  };

  const submitFlag = async () => {
    const trimmedReason = flagReason.trim();
    if (!trimmedReason) {
      setFlagFormError('Enter a reason before flagging this user.');
      return;
    }
    if (trimmedReason.length < 3 || trimmedReason.length > 500) {
      setFlagFormError('Use a reason between 3 and 500 characters.');
      return;
    }

    try {
      setFlagSubmitting(true);
      const res = await flagAdminUser(flagTarget._id, trimmedReason);
      onToast?.(res.data.message || 'User flagged for review.', 'success');
      setFlagTarget(null);
      setFlagReason('');
      setFlagFormError('');
      await Promise.allSettled([fetchUsers(), fetchFlaggedUsers()]);
      if (selectedDetail?.user?._id === flagTarget._id) {
        handleOpenDetail(flagTarget._id);
      }
    } catch (err) {
      setFlagFormError(err.response?.data?.message || 'Unable to flag this user.');
    } finally {
      setFlagSubmitting(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    try {
      if (confirmAction.type === 'status') {
        const res = await updateAdminUserStatus(confirmAction.user._id, confirmAction.nextActive);
        onToast?.(res.data.message || 'Account status updated.', 'success');
      } else if (confirmAction.type === 'role') {
        const res = await updateAdminUserRole(confirmAction.user._id, confirmAction.nextRole);
        onToast?.(res.data.message || 'User role updated.', 'success');
      } else if (confirmAction.type === 'resolve-flag') {
        const res = await resolveAdminUserFlag(confirmAction.user._id);
        onToast?.(res.data.message || 'User flag resolved.', 'success');
      }
      await Promise.allSettled([fetchUsers(), fetchFlaggedUsers()]);
      if (selectedDetail?.user?._id === confirmAction.user._id) {
        handleOpenDetail(confirmAction.user._id);
      }
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Action failed.', 'error');
    } finally {
      setConfirmAction(null);
    }
  };

  const getInitials = (name = 'U') => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const renderFlaggedUsers = () => (
    <>
      {flaggedError && (
        <div className="admin-error-banner">
          <span>{flaggedError}</span>
          <button type="button" className="admin-icon-btn" onClick={fetchFlaggedUsers}>
            <RotateCw size={14} /> Retry
          </button>
        </div>
      )}

      <div className="admin-toolbar">
        <div className="admin-toolbar-group">
          <div className="admin-search-box">
            <Search size={16} />
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search flagged users…"
              value={flaggedSearch}
              onChange={(e) => {
                setFlaggedSearch(e.target.value);
                setFlaggedPage(1);
              }}
            />
          </div>
        </div>
        <button type="button" className="admin-icon-btn" onClick={fetchFlaggedUsers} disabled={flaggedLoading}>
          <RotateCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="admin-panel" style={{ padding: '18px 20px' }}>
        {flaggedLoading ? (
          <LoadingSpinner fullPage={false} size="md" />
        ) : flaggedUsers.length === 0 ? (
          <div className="admin-empty-box">
            <Flag size={32} />
            <h4>No flagged users found</h4>
            <p>Flagged accounts will appear here for administrator review.</p>
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Reason</th>
                    <th>Flagged</th>
                    <th>Flagged By</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {flaggedUsers.map((flaggedUser) => (
                    <tr key={flaggedUser._id}>
                      <td>
                        <div className="admin-user-cell">
                          <div className="admin-avatar-xs">{getInitials(flaggedUser.name)}</div>
                          <div>
                            <span className="admin-cell-primary">{flaggedUser.name}</span>
                            <span className="admin-cell-secondary">{flaggedUser.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>{flaggedUser.flagReason || 'No reason provided'}</td>
                      <td>{formatDate(flaggedUser.flaggedAt)}</td>
                      <td>
                        <span className="admin-cell-primary">
                          {flaggedUser.flaggedBy?.name || 'Administrator'}
                        </span>
                        <span className="admin-cell-secondary">
                          {flaggedUser.flaggedBy?.email || '—'}
                        </span>
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <button
                            type="button"
                            className="admin-icon-btn"
                            onClick={() => handleOpenDetail(flaggedUser._id)}
                          >
                            <Eye size={14} />
                            <span>Details</span>
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn success"
                            onClick={() => setConfirmAction({ type: 'resolve-flag', user: flaggedUser })}
                          >
                            <Shield size={14} />
                            <span>Resolve</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <AdminPagination pagination={flaggedPagination} onPageChange={setFlaggedPage} />
          </>
        )}
      </div>
    </>
  );

  return (
    <div>
      <div className="admin-toolbar" style={{ marginBottom: 12 }}>
        <div className="admin-toolbar-group">
          <button
            type="button"
            className="admin-icon-btn"
            aria-pressed={userView === 'all'}
            onClick={() => setUserView('all')}
          >
            <Users2 size={14} /> All users
          </button>
          <button
            type="button"
            className="admin-icon-btn"
            aria-pressed={userView === 'flagged'}
            onClick={() => setUserView('flagged')}
          >
            <Flag size={14} /> Flagged users
          </button>
        </div>
      </div>

      {userView === 'flagged' ? renderFlaggedUsers() : (
        <>
      {error && (
        <div className="admin-error-banner">
          <span>{error}</span>
          <button type="button" className="admin-icon-btn" onClick={fetchUsers}>
            <RotateCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-group">
          <div className="admin-search-box">
            <Search size={16} />
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search by name or email…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            className="admin-select"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by role"
          >
            <option value="all">All Roles</option>
            <option value="user">Standard Users</option>
            <option value="admin">Administrators</option>
          </select>

          <select
            className="admin-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by status"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </select>

          <select
            className="admin-select"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [field, ord] = e.target.value.split(':');
              setSortBy(field);
              setSortOrder(ord);
              setPage(1);
            }}
            aria-label="Sort users"
          >
            <option value="createdAt:desc">Newest Registered</option>
            <option value="createdAt:asc">Oldest Registered</option>
            <option value="name:asc">Name (A–Z)</option>
            <option value="email:asc">Email (A–Z)</option>
          </select>
        </div>

        <button type="button" className="admin-icon-btn" onClick={fetchUsers} disabled={loading}>
          <RotateCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Users Table */}
      <div className="admin-panel" style={{ padding: '18px 20px' }}>
        {loading ? (
          <LoadingSpinner fullPage={false} size="md" />
        ) : users.length === 0 ? (
          <div className="admin-empty-box">
            <Users2 size={32} />
            <h4>No matching users found</h4>
            <p>Adjust your search term or role/status filters.</p>
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Activity</th>
                    <th>Registered</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = u._id === currentUser?._id;
                    return (
                      <tr key={u._id}>
                        <td>
                          <div className="admin-user-cell">
                            <div className="admin-avatar-xs">{getInitials(u.name)}</div>
                            <div>
                              <span className="admin-cell-primary">
                                {u.name} {isSelf && <span className="text-muted">(You)</span>}
                              </span>
                              <span className="admin-cell-secondary">{u.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className={`admin-pill role-${u.role}`}>
                            {u.role === 'admin' ? 'Admin' : 'User'}
                          </span>
                        </td>
                        <td>
                          <span className={`admin-pill ${u.isActive ? 'status-active' : 'status-inactive'}`}>
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </span>
                        </td>
                        <td>
                          <span className="admin-cell-primary">
                            {u.groupsCount} groups • {u.expensesPaidCount} paid
                          </span>
                          <span className="admin-cell-secondary">
                            {formatCurrency(u.expensesPaidTotal)} group paid • {u.transactionsCount} personal txns
                          </span>
                        </td>
                        <td>{formatDate(u.createdAt)}</td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              type="button"
                              className="admin-icon-btn"
                              onClick={() => handleOpenDetail(u._id)}
                              title="View user details"
                            >
                              <Eye size={14} />
                              <span>Details</span>
                            </button>

                            <button
                              type="button"
                              className={`admin-icon-btn ${u.isActive ? 'danger' : 'success'}`}
                              disabled={isSelf}
                              title={isSelf ? 'Cannot deactivate your own account' : u.isActive ? 'Deactivate user' : 'Activate user'}
                              onClick={() =>
                                setConfirmAction({
                                  type: 'status',
                                  user: u,
                                  nextActive: !u.isActive,
                                })
                              }
                            >
                              {u.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                              <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                            </button>

                            <button
                              type="button"
                              className="admin-icon-btn"
                              disabled={u.isFlagged}
                              title={u.isFlagged ? 'User already has an active flag' : 'Flag user for review'}
                              onClick={() => openFlagForm(u)}
                            >
                              <Flag size={14} />
                              <span>{u.isFlagged ? 'Flagged' : 'Flag'}</span>
                            </button>

                            <button
                              type="button"
                              className="admin-icon-btn"
                              disabled={isSelf}
                              title={isSelf ? 'Cannot change your own role' : 'Toggle role'}
                              onClick={() =>
                                setConfirmAction({
                                  type: 'role',
                                  user: u,
                                  nextRole: u.role === 'admin' ? 'user' : 'admin',
                                })
                              }
                            >
                              <Shield size={14} />
                              <span>{u.role === 'admin' ? 'Make User' : 'Make Admin'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <AdminPagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* User Details Modal */}
      {selectedDetail && (
        <div className="admin-detail-backdrop" onClick={() => setSelectedDetail(null)}>
          <div className="admin-detail-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-detail-header">
              <div>
                <h3>{selectedDetail.user?.name || 'User Details'}</h3>
                <p className="admin-panel-subtitle">{selectedDetail.user?.email || ''}</p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedDetail(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-detail-body">
              {detailLoading ? (
                <LoadingSpinner fullPage={false} size="md" />
              ) : (
                <>
                  <div className="admin-detail-grid">
                    <div className="admin-detail-kv">
                      <label>Account Role & Status</label>
                      <span>
                        {selectedDetail.user?.role?.toUpperCase()} •{' '}
                        {selectedDetail.user?.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </div>
                    <div className="admin-detail-kv">
                      <label>Registered On</label>
                      <span>{formatDate(selectedDetail.user?.createdAt)}</span>
                    </div>
                    <div className="admin-detail-kv">
                      <label>Personal Diary Summary</label>
                      <span>
                        {selectedDetail.stats?.personalTxnCount || 0} txns (+{formatCurrency(selectedDetail.stats?.personalIncome || 0)} / -{formatCurrency(selectedDetail.stats?.personalExpense || 0)})
                      </span>
                    </div>
                    <div className="admin-detail-kv">
                      <label>User ID</label>
                      <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{selectedDetail.user?._id}</span>
                    </div>
                  </div>

                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>Groups ({selectedDetail.groups?.length || 0})</h4>
                    {!selectedDetail.groups?.length ? (
                      <p className="text-muted" style={{ fontSize: 13 }}>Not a member of any group.</p>
                    ) : (
                      <div className="admin-mini-list">
                        {selectedDetail.groups.map((g) => (
                          <div key={g._id} className="admin-mini-item">
                            <div>
                              <span className="admin-cell-primary">{g.name}</span>
                              <span className="admin-cell-secondary">
                                {g.membersCount} members • Created {formatDate(g.createdAt)}
                              </span>
                            </div>
                            <span className="admin-pill role-user">
                              {g.isCreator ? 'Creator' : 'Member'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>
                      Recent Group Expenses ({selectedDetail.recentGroupExpenses?.length || 0})
                    </h4>
                    {!selectedDetail.recentGroupExpenses?.length ? (
                      <p className="text-muted" style={{ fontSize: 13 }}>No group expenses found.</p>
                    ) : (
                      <div className="admin-mini-list">
                        {selectedDetail.recentGroupExpenses.map((e) => (
                          <div key={e._id} className="admin-mini-item">
                            <div>
                              <span className="admin-cell-primary">{e.title}</span>
                              <span className="admin-cell-secondary">
                                {e.groupId?.name || 'Group'} • Paid by {e.paidBy?.name || 'Member'} • {formatDate(e.date)}
                              </span>
                            </div>
                            <strong>{formatCurrency(e.totalAmount)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Status or Role Change */}
      <ConfirmModal
        isOpen={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'status'
            ? confirmAction.nextActive
              ? 'Activate User Account?'
              : 'Deactivate User Account?'
            : confirmAction?.type === 'role'
              ? 'Change User Role?'
              : 'Resolve User Flag?'
        }
        message={
          confirmAction?.type === 'status'
            ? confirmAction.nextActive
              ? `Restore login and API access for ${confirmAction?.user?.name} (${confirmAction?.user?.email})?`
              : `Deactivating ${confirmAction?.user?.name} will immediately block them from logging in or using existing sessions.`
            : confirmAction?.type === 'role'
              ? `Change ${confirmAction?.user?.name}'s role to ${confirmAction?.nextRole?.toUpperCase()}?`
              : `Resolve the active moderation flag for ${confirmAction?.user?.name}?`
        }
        confirmText={
          confirmAction?.type === 'status'
            ? confirmAction.nextActive
              ? 'Activate Account'
              : 'Deactivate Account'
            : confirmAction?.type === 'role' ? 'Update Role' : 'Resolve Flag'
        }
        isDanger={confirmAction?.type === 'status' && !confirmAction.nextActive}
        onConfirm={executeConfirmedAction}
        onCancel={() => setConfirmAction(null)}
      />
        </>
      )}

      {flagTarget && (
        <div className="admin-detail-backdrop" onClick={() => !flagSubmitting && setFlagTarget(null)}>
          <div className="admin-detail-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-detail-header">
              <div>
                <h3>Flag User for Review</h3>
                <p className="admin-panel-subtitle">{flagTarget.name} · {flagTarget.email}</p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setFlagTarget(null)}
                disabled={flagSubmitting}
                aria-label="Close flag form"
              >
                <X size={18} />
              </button>
            </div>
            <div className="admin-detail-body">
              <label htmlFor="flag-reason" className="admin-detail-kv">
                <span>Reason</span>
                <textarea
                  id="flag-reason"
                  className="admin-search-input"
                  rows="4"
                  maxLength="500"
                  value={flagReason}
                  onChange={(e) => {
                    setFlagReason(e.target.value);
                    setFlagFormError('');
                  }}
                  placeholder="Describe the suspicious activity or moderation concern"
                  disabled={flagSubmitting}
                />
              </label>
              {flagFormError && <div className="admin-error-banner" role="alert">{flagFormError}</div>}
              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setFlagTarget(null)} disabled={flagSubmitting}>
                  Cancel
                </button>
                <button type="button" className="btn-primary" onClick={submitFlag} disabled={flagSubmitting}>
                  {flagSubmitting ? 'Submitting…' : 'Flag User'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminUsers;
