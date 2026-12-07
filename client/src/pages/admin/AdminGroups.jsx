// src/pages/admin/AdminGroups.jsx
// Groups Management: list all groups, search/filter/sort/paginate, inspect full settlement & expense details, delete group

import { useState, useEffect, useCallback } from 'react';
import {
  getAdminGroups,
  getAdminGroupById,
  deleteAdminGroup,
} from '../../services/adminService';
import AdminPagination from '../../components/admin/AdminPagination';
import ConfirmModal from '../../components/ConfirmModal';
import LoadingSpinner from '../../components/LoadingSpinner';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Search,
  Eye,
  Trash2,
  FolderKanban,
  X,
  RotateCw,
  ArrowRight,
} from 'lucide-react';

function AdminGroups({ onToast }) {
  const [groups, setGroups] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await getAdminGroups({
        search,
        status: statusFilter,
        sortBy,
        sortOrder,
        page,
        limit: 10,
      });
      setGroups(res.data.data || []);
      setPagination(res.data.pagination || null);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load groups.';
      setError(msg);
      onToast?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sortBy, sortOrder, page, onToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchGroups();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchGroups]);

  const handleOpenDetail = async (groupId) => {
    try {
      setDetailLoading(true);
      setSelectedDetail({ loading: true });
      const res = await getAdminGroupById(groupId);
      setSelectedDetail(res.data.data);
    } catch (err) {
      setSelectedDetail(null);
      onToast?.(err.response?.data?.message || 'Failed to load group details.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!deleteTarget) return;
    try {
      const res = await deleteAdminGroup(deleteTarget._id);
      onToast?.(res.data.message || 'Group deleted.', 'info');
      if (selectedDetail?.group?._id === deleteTarget._id) {
        setSelectedDetail(null);
      }
      fetchGroups();
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to delete group.', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      {error && (
        <div className="admin-error-banner">
          <span>{error}</span>
          <button type="button" className="admin-icon-btn" onClick={fetchGroups}>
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
              placeholder="Search group name or creator…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            className="admin-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by settlement status"
          >
            <option value="all">All Statuses</option>
            <option value="unsettled">Has Pending Balances</option>
            <option value="settled">Fully Settled</option>
            <option value="empty">No Expenses Yet</option>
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
            aria-label="Sort groups"
          >
            <option value="createdAt:desc">Newest Created</option>
            <option value="createdAt:asc">Oldest Created</option>
            <option value="totalAmount:desc">Highest Spend</option>
            <option value="membersCount:desc">Most Members</option>
            <option value="name:asc">Name (A–Z)</option>
          </select>
        </div>

        <button type="button" className="admin-icon-btn" onClick={fetchGroups} disabled={loading}>
          <RotateCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="admin-panel" style={{ padding: '18px 20px' }}>
        {loading ? (
          <LoadingSpinner fullPage={false} size="md" />
        ) : groups.length === 0 ? (
          <div className="admin-empty-box">
            <FolderKanban size={32} />
            <h4>No groups found</h4>
            <p>Try clearing your search or status filter.</p>
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Group</th>
                    <th>Creator</th>
                    <th>Members</th>
                    <th>Financial Summary</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g._id}>
                      <td>
                        <span className="admin-cell-primary">{g.name}</span>
                        <span className="admin-cell-secondary">{g.expenseCount} expenses</span>
                      </td>
                      <td>
                        <span className="admin-cell-primary">{g.createdBy?.name || 'Unknown'}</span>
                        <span className="admin-cell-secondary">{g.createdBy?.email || ''}</span>
                      </td>
                      <td>
                        <strong>{g.membersCount}</strong> members
                      </td>
                      <td>
                        <span className="admin-cell-primary">{formatCurrency(g.totalExpenseAmount)}</span>
                        <span className="admin-cell-secondary">
                          Settled: {formatCurrency(g.totalPaidAmount)} • Pending: {formatCurrency(g.pendingAmount)}
                        </span>
                      </td>
                      <td>
                        <span className={`admin-pill status-${g.settlementStatus}`}>
                          {g.settlementStatus === 'unsettled'
                            ? `${g.pendingSettlementsCount} Pending`
                            : g.settlementStatus === 'settled'
                              ? 'Settled'
                              : 'No Bills'}
                        </span>
                      </td>
                      <td>{formatDate(g.createdAt)}</td>
                      <td>
                        <div className="admin-row-actions">
                          <button
                            type="button"
                            className="admin-icon-btn"
                            onClick={() => handleOpenDetail(g._id)}
                          >
                            <Eye size={14} />
                            <span>Inspect</span>
                          </button>
                          <button
                            type="button"
                            className="admin-icon-btn danger"
                            onClick={() => setDeleteTarget(g)}
                            title="Delete group"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <AdminPagination pagination={pagination} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Group Details Modal */}
      {selectedDetail && (
        <div className="admin-detail-backdrop" onClick={() => setSelectedDetail(null)}>
          <div className="admin-detail-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-detail-header">
              <div>
                <h3>{selectedDetail.group?.name || 'Group Details'}</h3>
                <p className="admin-panel-subtitle">
                  Created by {selectedDetail.group?.createdBy?.name || 'Unknown'} on{' '}
                  {formatDate(selectedDetail.group?.createdAt)}
                </p>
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
                      <label>Total Group Expenses</label>
                      <span>
                        {formatCurrency(selectedDetail.financialSummary?.totalExpenseAmount || 0)} (
                        {selectedDetail.financialSummary?.expenseCount || 0} bills)
                      </span>
                    </div>
                    <div className="admin-detail-kv">
                      <label>Settlements Overview</label>
                      <span>
                        Paid: {formatCurrency(selectedDetail.financialSummary?.totalSettledAmount || 0)} • Pending:{' '}
                        {formatCurrency(selectedDetail.financialSummary?.pendingAmount || 0)}
                      </span>
                    </div>
                  </div>

                  {/* Members */}
                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>
                      Members ({selectedDetail.group?.members?.length || 0})
                    </h4>
                    <div className="admin-mini-list">
                      {(selectedDetail.group?.members || []).map((m) => {
                        const balEntry = (selectedDetail.settlement?.balances || []).find(
                          (b) => b.userId === m._id
                        );
                        const bal = balEntry?.amount ?? 0;
                        return (
                          <div key={m._id} className="admin-mini-item">
                            <div>
                              <span className="admin-cell-primary">
                                {m.name}{' '}
                                {m._id === selectedDetail.group?.createdBy?._id && (
                                  <span className="admin-pill role-user" style={{ marginLeft: 6 }}>
                                    Creator
                                  </span>
                                )}
                              </span>
                              <span className="admin-cell-secondary">{m.email}</span>
                            </div>
                            <strong
                              style={{
                                color:
                                  bal > 0.005
                                    ? 'var(--green-deep)'
                                    : bal < -0.005
                                      ? 'var(--red-deep)'
                                      : 'var(--ink-muted)',
                              }}
                            >
                              {bal > 0.005
                                ? `+${formatCurrency(bal)}`
                                : bal < -0.005
                                  ? `-${formatCurrency(Math.abs(bal))}`
                                  : 'Settled'}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Pending Settlement Plan */}
                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>
                      Pending Repayments ({selectedDetail.settlement?.pendingTransactions?.length || 0})
                    </h4>
                    {!selectedDetail.settlement?.pendingTransactions?.length ? (
                      <p className="text-muted" style={{ fontSize: 13 }}>All balances are settled.</p>
                    ) : (
                      <div className="admin-mini-list">
                        {selectedDetail.settlement.pendingTransactions.map((t, idx) => (
                          <div key={idx} className="admin-mini-item">
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <strong>{t.fromName}</strong>
                              <ArrowRight size={14} />
                              <strong>{t.toName}</strong>
                            </span>
                            <span className="admin-pill status-pending">{formatCurrency(t.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Group Expenses */}
                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>
                      Group Expenses ({selectedDetail.expenses?.length || 0})
                    </h4>
                    {!selectedDetail.expenses?.length ? (
                      <p className="text-muted" style={{ fontSize: 13 }}>No expenses recorded yet.</p>
                    ) : (
                      <div className="admin-mini-list">
                        {selectedDetail.expenses.map((exp) => (
                          <div key={exp._id} className="admin-mini-item">
                            <div>
                              <span className="admin-cell-primary">{exp.title}</span>
                              <span className="admin-cell-secondary">
                                Paid by {exp.paidBy?.name || 'Member'} • {exp.splitType} split • {formatDate(exp.date)}
                              </span>
                            </div>
                            <strong>{formatCurrency(exp.totalAmount)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Completed Payments */}
                  <div>
                    <h4 style={{ margin: '0 0 8px' }}>
                      Recorded Payments ({selectedDetail.payments?.length || 0})
                    </h4>
                    {!selectedDetail.payments?.length ? (
                      <p className="text-muted" style={{ fontSize: 13 }}>No payments recorded yet.</p>
                    ) : (
                      <div className="admin-mini-list">
                        {selectedDetail.payments.map((p) => (
                          <div key={p._id} className="admin-mini-item">
                            <span>
                              <strong>{p.from?.name || 'Member'}</strong> → <strong>{p.to?.name || 'Member'}</strong>{' '}
                              <span className="text-muted">• {formatDate(p.paidAt || p.createdAt)}</span>
                            </span>
                            <span className="admin-pill status-completed">{formatCurrency(p.amount)}</span>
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

      {/* Delete Group Confirm Modal */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Group Permanently?"
        message={`Deleting "${deleteTarget?.name}" will also permanently remove its ${deleteTarget?.expenseCount || 0} group expenses and ${deleteTarget?.paymentsCount || 0} settlement payment records.`}
        confirmText="Delete Group"
        isDanger={true}
        onConfirm={handleDeleteGroup}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default AdminGroups;
