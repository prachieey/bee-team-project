// src/pages/admin/AdminSettlements.jsx
// Settlements Management: view pending (settlementEngine) and completed (GroupPayment) settlements across all groups

import { useState, useEffect, useCallback } from 'react';
import { getAdminSettlements, getAdminGroupById } from '../../services/adminService';
import AdminPagination from '../../components/admin/AdminPagination';
import LoadingSpinner from '../../components/LoadingSpinner';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Search,
  Eye,
  Scale,
  ArrowRight,
  X,
  RotateCw,
} from 'lucide-react';

function AdminSettlements({ onToast }) {
  const [settlements, setSettlements] = useState([]);
  const [summary, setSummary] = useState(null);
  const [groupOptions, setGroupOptions] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('all');
  const [groupId, setGroupId] = useState('all');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sort, setSort] = useState('date:desc');
  const [page, setPage] = useState(1);

  const [selectedItem, setSelectedItem] = useState(null);
  const [groupContext, setGroupContext] = useState(null);
  const [contextLoading, setContextLoading] = useState(false);

  const fetchSettlements = useCallback(async () => {
    try {
      setLoading(true);
      const [sortBy, sortOrder] = sort.split(':');
      const res = await getAdminSettlements({
        status: statusFilter,
        groupId,
        search,
        startDate,
        endDate,
        sortBy,
        sortOrder,
        page,
        limit: 10,
      });
      setSettlements(res.data.data || []);
      setSummary(res.data.summary || null);
      setGroupOptions(res.data.filterOptions?.groups || []);
      setPagination(res.data.pagination || null);
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to load settlements.', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, groupId, search, startDate, endDate, sort, page, onToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSettlements();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchSettlements]);

  const handleOpenDetail = async (item) => {
    setSelectedItem(item);
    setGroupContext(null);
    if (!item.group?._id) return;
    try {
      setContextLoading(true);
      const res = await getAdminGroupById(item.group._id);
      setGroupContext(res.data.data);
    } catch {
      setGroupContext(null);
    } finally {
      setContextLoading(false);
    }
  };

  const totalCount = summary?.totalCount || 0;
  const completedCount = summary?.completedCount || 0;
  const completionPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;

  return (
    <div>
      {/* Settlement Statistics Cards */}
      <div className="admin-kpi-grid" style={{ marginBottom: 20 }}>
        <div className="admin-kpi-card accent-dark">
          <span className="admin-kpi-label">Total Settlements</span>
          <div className="admin-kpi-value">{totalCount}</div>
          <span className="admin-kpi-sub">
            Total value: {formatCurrency(summary?.totalAmount || 0)} • {completionPct}% completed
          </span>
        </div>

        <div className="admin-kpi-card accent-lime">
          <span className="admin-kpi-label">Completed Payments</span>
          <div className="admin-kpi-value">{completedCount}</div>
          <span className="admin-kpi-sub">
            Settled volume: {formatCurrency(summary?.completedAmount || 0)}
          </span>
        </div>

        <div className="admin-kpi-card accent-pink">
          <span className="admin-kpi-label">Pending Repayments</span>
          <div className="admin-kpi-value">{summary?.pendingCount || 0}</div>
          <span className="admin-kpi-sub">
            Outstanding: {formatCurrency(summary?.pendingAmount || 0)}
          </span>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="admin-toolbar">
        <div className="admin-toolbar-group">
          <div className="admin-search-box">
            <Search size={16} />
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search payer, receiver, or group…"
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
            <option value="pending">Pending Only</option>
            <option value="completed">Completed Only</option>
          </select>

          <select
            className="admin-select"
            value={groupId}
            onChange={(e) => {
              setGroupId(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by group"
          >
            <option value="all">All Groups</option>
            {groupOptions.map((g) => (
              <option key={g._id} value={g._id}>
                {g.name}
              </option>
            ))}
          </select>

          <input
            type="date"
            className="admin-date-input"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
          />
          <input
            type="date"
            className="admin-date-input"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
          />

          <select
            className="admin-select"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="date:desc">Newest Date</option>
            <option value="date:asc">Oldest Date</option>
            <option value="amount:desc">Highest Amount</option>
            <option value="amount:asc">Lowest Amount</option>
          </select>
        </div>

        <button type="button" className="admin-icon-btn" onClick={fetchSettlements} disabled={loading}>
          <RotateCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Settlements Table */}
      <div className="admin-panel" style={{ padding: '18px 20px' }}>
        {loading ? (
          <LoadingSpinner fullPage={false} size="md" />
        ) : settlements.length === 0 ? (
          <div className="admin-empty-box">
            <Scale size={32} />
            <h4>No settlement records match your filters</h4>
            <p>Try switching status or clearing search criteria.</p>
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Payer (From)</th>
                    <th>Receiver (To)</th>
                    <th>Group</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {settlements.map((s) => (
                    <tr key={s._id}>
                      <td>
                        <span className="admin-cell-primary">{s.from?.name || 'Member'}</span>
                        <span className="admin-cell-secondary">{s.from?.email || ''}</span>
                      </td>
                      <td>
                        <span className="admin-cell-primary">{s.to?.name || 'Member'}</span>
                        <span className="admin-cell-secondary">{s.to?.email || ''}</span>
                      </td>
                      <td>{s.group?.name || 'Group'}</td>
                      <td>
                        <strong>{formatCurrency(s.amount)}</strong>
                      </td>
                      <td>
                        <span className={`admin-pill status-${s.status}`}>
                          {s.status === 'completed' ? 'Completed' : 'Pending'}
                        </span>
                      </td>
                      <td>{formatDate(s.date)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="admin-icon-btn"
                          onClick={() => handleOpenDetail(s)}
                        >
                          <Eye size={14} />
                          <span>View</span>
                        </button>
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

      {/* Settlement Detail Modal */}
      {selectedItem && (
        <div className="admin-detail-backdrop" onClick={() => setSelectedItem(null)}>
          <div className="admin-detail-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-detail-header">
              <div>
                <h3>Settlement Record</h3>
                <p className="admin-panel-subtitle">
                  {selectedItem.group?.name || 'Group'} •{' '}
                  {selectedItem.status === 'completed' ? 'Recorded Payment' : 'Computed Pending Repayment'}
                </p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedItem(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-detail-body">
              <div className="admin-mini-item" style={{ padding: '14px 18px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <strong>{selectedItem.from?.name}</strong>
                  <ArrowRight size={16} />
                  <strong>{selectedItem.to?.name}</strong>
                </div>
                <strong style={{ fontSize: 18 }}>{formatCurrency(selectedItem.amount)}</strong>
              </div>

              <div className="admin-detail-grid">
                <div className="admin-detail-kv">
                  <label>Status</label>
                  <span style={{ textTransform: 'capitalize' }}>{selectedItem.status}</span>
                </div>
                <div className="admin-detail-kv">
                  <label>{selectedItem.status === 'completed' ? 'Paid At' : 'Latest Expense Date'}</label>
                  <span>{formatDate(selectedItem.date)}</span>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 8px' }}>Group Net Balances (via Settlement Engine)</h4>
                {contextLoading ? (
                  <LoadingSpinner fullPage={false} size="sm" />
                ) : !groupContext?.settlement?.balances?.length ? (
                  <p className="text-muted" style={{ fontSize: 13 }}>Group balance context unavailable.</p>
                ) : (
                  <div className="admin-mini-list">
                    {groupContext.settlement.balances.map((b) => (
                      <div key={b.userId} className="admin-mini-item">
                        <span>
                          <strong>{b.name}</strong>{' '}
                          <span className="text-muted">({b.status})</span>
                        </span>
                        <strong
                          style={{
                            color:
                              b.amount > 0.005
                                ? 'var(--green-deep)'
                                : b.amount < -0.005
                                  ? 'var(--red-deep)'
                                  : 'var(--ink-muted)',
                          }}
                        >
                          {b.amount > 0.005
                            ? `+${formatCurrency(b.amount)}`
                            : b.amount < -0.005
                              ? `-${formatCurrency(Math.abs(b.amount))}`
                              : formatCurrency(0)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminSettlements;
