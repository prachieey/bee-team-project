// src/pages/admin/AdminExpenses.jsx
// Expense Management: Group Expenses across all groups + Categorized Personal Transactions

import { useState, useEffect, useCallback } from 'react';
import {
  getAdminExpenses,
  getAdminPersonalTransactions,
} from '../../services/adminService';
import AdminPagination from '../../components/admin/AdminPagination';
import LoadingSpinner from '../../components/LoadingSpinner';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Search,
  Eye,
  ReceiptText,
  X,
  RotateCw,
  Image as ImageIcon,
} from 'lucide-react';

const API_ORIGIN = 'http://localhost:5000';

function AdminExpenses({ onToast }) {
  const [activeTab, setActiveTab] = useState('group'); // 'group' | 'personal'

  // Group Expenses State
  const [expenses, setExpenses] = useState([]);
  const [groupSummary, setGroupSummary] = useState(null);
  const [groupOptions, setGroupOptions] = useState([]);
  const [groupPagination, setGroupPagination] = useState(null);
  const [gSearch, setGSearch] = useState('');
  const [gGroupId, setGGroupId] = useState('all');
  const [gSplitType, setGSplitType] = useState('all');
  const [gStartDate, setGStartDate] = useState('');
  const [gEndDate, setGEndDate] = useState('');
  const [gSort, setGSort] = useState('date:desc');
  const [gPage, setGPage] = useState(1);

  // Personal Transactions State
  const [txns, setTxns] = useState([]);
  const [txnSummary, setTxnSummary] = useState(null);
  const [categoryOptions, setCategoryOptions] = useState([]);
  const [txnPagination, setTxnPagination] = useState(null);
  const [pSearch, setPSearch] = useState('');
  const [pType, setPType] = useState('expense');
  const [pCategory, setPCategory] = useState('all');
  const [pStartDate, setPStartDate] = useState('');
  const [pEndDate, setPEndDate] = useState('');
  const [pSort, setPSort] = useState('date:desc');
  const [pPage, setPPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [selectedExpense, setSelectedExpense] = useState(null);

  const fetchGroupExpenses = useCallback(async () => {
    try {
      setLoading(true);
      const [sortBy, sortOrder] = gSort.split(':');
      const res = await getAdminExpenses({
        search: gSearch,
        groupId: gGroupId,
        splitType: gSplitType,
        startDate: gStartDate,
        endDate: gEndDate,
        sortBy,
        sortOrder,
        page: gPage,
        limit: 10,
      });
      setExpenses(res.data.data || []);
      setGroupSummary(res.data.summary || null);
      setGroupOptions(res.data.filterOptions?.groups || []);
      setGroupPagination(res.data.pagination || null);
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to load group expenses.', 'error');
    } finally {
      setLoading(false);
    }
  }, [gSearch, gGroupId, gSplitType, gStartDate, gEndDate, gSort, gPage, onToast]);

  const fetchPersonalTxns = useCallback(async () => {
    try {
      setLoading(true);
      const [sortBy, sortOrder] = pSort.split(':');
      const res = await getAdminPersonalTransactions({
        search: pSearch,
        type: pType,
        category: pCategory,
        startDate: pStartDate,
        endDate: pEndDate,
        sortBy,
        sortOrder,
        page: pPage,
        limit: 10,
      });
      setTxns(res.data.data || []);
      setTxnSummary(res.data.summary || null);
      setCategoryOptions(res.data.filterOptions?.categories || []);
      setTxnPagination(res.data.pagination || null);
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to load personal transactions.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pSearch, pType, pCategory, pStartDate, pEndDate, pSort, pPage, onToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activeTab === 'group') fetchGroupExpenses();
      else fetchPersonalTxns();
    }, 180);
    return () => clearTimeout(timer);
  }, [activeTab, fetchGroupExpenses, fetchPersonalTxns]);

  const splitBreakdown = groupSummary?.splitBreakdown || [];

  return (
    <div>
      {/* Mode Switcher */}
      <div className="admin-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'group'}
          className={`admin-tab-btn ${activeTab === 'group' ? 'active' : ''}`}
          onClick={() => setActiveTab('group')}
        >
          Group Expenses
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'personal'}
          className={`admin-tab-btn ${activeTab === 'personal' ? 'active' : ''}`}
          onClick={() => setActiveTab('personal')}
        >
          Personal Expenses & Categories
        </button>
      </div>

      {activeTab === 'group' ? (
        <>
          {/* Group Expense Distribution Summary */}
          <div className="admin-kpi-grid" style={{ marginBottom: 20 }}>
            <div className="admin-kpi-card accent-lime">
              <span className="admin-kpi-label">Filtered Group Bills</span>
              <div className="admin-kpi-value">{groupSummary?.count ?? 0}</div>
              <span className="admin-kpi-sub">
                {splitBreakdown.map((s) => `${s.splitType}: ${s.count}`).join(' • ') || 'No split records'}
              </span>
            </div>
            <div className="admin-kpi-card accent-dark">
              <span className="admin-kpi-label">Filtered Total Amount</span>
              <div className="admin-kpi-value">{formatCurrency(groupSummary?.totalAmount || 0)}</div>
              <span className="admin-kpi-sub">Sum across matching group expenses</span>
            </div>
            <div className="admin-kpi-card">
              <span className="admin-kpi-label">Average / Largest Bill</span>
              <div className="admin-kpi-value">{formatCurrency(groupSummary?.avgAmount || 0)}</div>
              <span className="admin-kpi-sub">
                Largest: {formatCurrency(groupSummary?.maxAmount || 0)}
              </span>
            </div>
          </div>

          {/* Filters */}
          <div className="admin-toolbar">
            <div className="admin-toolbar-group">
              <div className="admin-search-box">
                <Search size={16} />
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Search title, payer, or group…"
                  value={gSearch}
                  onChange={(e) => {
                    setGSearch(e.target.value);
                    setGPage(1);
                  }}
                />
              </div>

              <select
                className="admin-select"
                value={gGroupId}
                onChange={(e) => {
                  setGGroupId(e.target.value);
                  setGPage(1);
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

              <select
                className="admin-select"
                value={gSplitType}
                onChange={(e) => {
                  setGSplitType(e.target.value);
                  setGPage(1);
                }}
                aria-label="Filter by split type"
              >
                <option value="all">All Split Types</option>
                <option value="equal">Equal Split</option>
                <option value="custom">Custom Split</option>
              </select>

              <input
                type="date"
                className="admin-date-input"
                value={gStartDate}
                onChange={(e) => {
                  setGStartDate(e.target.value);
                  setGPage(1);
                }}
                aria-label="Start date"
              />
              <input
                type="date"
                className="admin-date-input"
                value={gEndDate}
                onChange={(e) => {
                  setGEndDate(e.target.value);
                  setGPage(1);
                }}
                aria-label="End date"
              />

              <select
                className="admin-select"
                value={gSort}
                onChange={(e) => {
                  setGSort(e.target.value);
                  setGPage(1);
                }}
                aria-label="Sort group expenses"
              >
                <option value="date:desc">Newest Date</option>
                <option value="date:asc">Oldest Date</option>
                <option value="totalAmount:desc">Highest Amount</option>
                <option value="totalAmount:asc">Lowest Amount</option>
              </select>
            </div>

            <button type="button" className="admin-icon-btn" onClick={fetchGroupExpenses} disabled={loading}>
              <RotateCw size={14} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="admin-panel" style={{ padding: '18px 20px' }}>
            {loading ? (
              <LoadingSpinner fullPage={false} size="md" />
            ) : expenses.length === 0 ? (
              <div className="admin-empty-box">
                <ReceiptText size={32} />
                <h4>No group expenses match your filters</h4>
                <p>Adjust group, split type, or date range filters.</p>
              </div>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Expense Title</th>
                        <th>Group</th>
                        <th>Paid By</th>
                        <th>Split</th>
                        <th>Amount</th>
                        <th>Date</th>
                        <th style={{ textAlign: 'right' }}>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expenses.map((exp) => (
                        <tr key={exp._id}>
                          <td>
                            <span className="admin-cell-primary">{exp.title}</span>
                            <span className="admin-cell-secondary">
                              {exp.category || 'Other'} • {exp.participants?.length || 0} participants
                              {exp.receiptImage ? ' • Receipt attached' : ''}
                            </span>
                          </td>
                          <td>{exp.groupId?.name || 'Unknown Group'}</td>
                          <td>
                            <span className="admin-cell-primary">{exp.paidBy?.name || 'Member'}</span>
                            <span className="admin-cell-secondary">{exp.paidBy?.email || ''}</span>
                          </td>
                          <td>
                            <span className={`admin-pill split-${exp.splitType || 'equal'}`}>
                              {exp.splitType === 'custom' ? 'Custom' : 'Equal'}
                            </span>
                          </td>
                          <td>
                            <strong>{formatCurrency(exp.totalAmount)}</strong>
                          </td>
                          <td>{formatDate(exp.date)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="admin-icon-btn"
                              onClick={() => setSelectedExpense(exp)}
                            >
                              <Eye size={14} />
                              <span>Inspect</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <AdminPagination pagination={groupPagination} onPageChange={setGPage} />
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Personal Transactions Summary */}
          <div className="admin-kpi-grid" style={{ marginBottom: 20 }}>
            <div className="admin-kpi-card accent-dark">
              <span className="admin-kpi-label">Matching Records</span>
              <div className="admin-kpi-value">{txnSummary?.count ?? 0}</div>
              <span className="admin-kpi-sub">Personal transactions across users</span>
            </div>
            <div className="admin-kpi-card accent-pink">
              <span className="admin-kpi-label">Filtered Volume</span>
              <div className="admin-kpi-value">{formatCurrency(txnSummary?.totalAmount || 0)}</div>
              <span className="admin-kpi-sub">Sum of matching records</span>
            </div>
            <div className="admin-kpi-card">
              <span className="admin-kpi-label">Top Category</span>
              <div className="admin-kpi-value">
                {txnSummary?.categoryBreakdown?.[0]?.category || '—'}
              </div>
              <span className="admin-kpi-sub">
                {txnSummary?.categoryBreakdown?.[0]
                  ? formatCurrency(txnSummary.categoryBreakdown[0].totalAmount)
                  : 'No category data'}
              </span>
            </div>
          </div>

          <div className="admin-toolbar">
            <div className="admin-toolbar-group">
              <div className="admin-search-box">
                <Search size={16} />
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Search description, category, or user…"
                  value={pSearch}
                  onChange={(e) => {
                    setPSearch(e.target.value);
                    setPPage(1);
                  }}
                />
              </div>

              <select
                className="admin-select"
                value={pType}
                onChange={(e) => {
                  setPType(e.target.value);
                  setPPage(1);
                }}
                aria-label="Filter by transaction type"
              >
                <option value="all">All Types</option>
                <option value="expense">Expenses Only</option>
                <option value="income">Income Only</option>
              </select>

              <select
                className="admin-select"
                value={pCategory}
                onChange={(e) => {
                  setPCategory(e.target.value);
                  setPPage(1);
                }}
                aria-label="Filter by category"
              >
                <option value="all">All Categories</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <input
                type="date"
                className="admin-date-input"
                value={pStartDate}
                onChange={(e) => {
                  setPStartDate(e.target.value);
                  setPPage(1);
                }}
              />
              <input
                type="date"
                className="admin-date-input"
                value={pEndDate}
                onChange={(e) => {
                  setPEndDate(e.target.value);
                  setPPage(1);
                }}
              />

              <select
                className="admin-select"
                value={pSort}
                onChange={(e) => {
                  setPSort(e.target.value);
                  setPPage(1);
                }}
              >
                <option value="date:desc">Newest Date</option>
                <option value="date:asc">Oldest Date</option>
                <option value="amount:desc">Highest Amount</option>
                <option value="amount:asc">Lowest Amount</option>
              </select>
            </div>

            <button type="button" className="admin-icon-btn" onClick={fetchPersonalTxns} disabled={loading}>
              <RotateCw size={14} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="admin-panel" style={{ padding: '18px 20px' }}>
            {loading ? (
              <LoadingSpinner fullPage={false} size="md" />
            ) : txns.length === 0 ? (
              <div className="admin-empty-box">
                <ReceiptText size={32} />
                <h4>No personal transactions match your filters</h4>
                <p>Try adjusting type, category, or date range.</p>
              </div>
            ) : (
              <>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Description</th>
                        <th>User</th>
                        <th>Type</th>
                        <th>Amount</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {txns.map((t) => (
                        <tr key={t._id}>
                          <td>
                            <strong>{t.category}</strong>
                          </td>
                          <td>{t.description || '—'}</td>
                          <td>
                            <span className="admin-cell-primary">{t.userId?.name || 'User'}</span>
                            <span className="admin-cell-secondary">{t.userId?.email || ''}</span>
                          </td>
                          <td>
                            <span className={`admin-pill ${t.type === 'income' ? 'status-active' : 'status-inactive'}`}>
                              {t.type}
                            </span>
                          </td>
                          <td>
                            <strong>{formatCurrency(t.amount)}</strong>
                          </td>
                          <td>{formatDate(t.date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <AdminPagination pagination={txnPagination} onPageChange={setPPage} />
              </>
            )}
          </div>
        </>
      )}

      {/* Group Expense Detail Modal */}
      {selectedExpense && (
        <div className="admin-detail-backdrop" onClick={() => setSelectedExpense(null)}>
          <div className="admin-detail-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="admin-detail-header">
              <div>
                <h3>{selectedExpense.title}</h3>
                <p className="admin-panel-subtitle">
                  {selectedExpense.groupId?.name || 'Group'} • {formatDate(selectedExpense.date)}
                </p>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedExpense(null)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-detail-body">
              <div className="admin-detail-grid">
                <div className="admin-detail-kv">
                  <label>Total Amount</label>
                  <span>{formatCurrency(selectedExpense.totalAmount)}</span>
                </div>
                <div className="admin-detail-kv">
                  <label>Split Method & Category</label>
                  <span style={{ textTransform: 'capitalize' }}>
                    {selectedExpense.splitType} Split • {selectedExpense.category || 'Other'}
                  </span>
                </div>
                <div className="admin-detail-kv">
                  <label>Paid By</label>
                  <span>
                    {selectedExpense.paidBy?.name || 'Member'} ({selectedExpense.paidBy?.email || ''})
                  </span>
                </div>
                <div className="admin-detail-kv">
                  <label>Recorded By</label>
                  <span>{selectedExpense.createdBy?.name || 'Member'}</span>
                </div>
              </div>

              <div>
                <h4 style={{ margin: '0 0 8px' }}>
                  Participant Shares ({selectedExpense.participants?.length || 0})
                </h4>
                <div className="admin-mini-list">
                  {(selectedExpense.participants || []).map((p, idx) => {
                    const pct =
                      selectedExpense.totalAmount > 0
                        ? Math.round((p.share / selectedExpense.totalAmount) * 100)
                        : 0;
                    return (
                      <div key={p.userId?._id || idx} className="admin-mini-item">
                        <div>
                          <span className="admin-cell-primary">{p.userId?.name || 'Member'}</span>
                          <span className="admin-cell-secondary">{p.userId?.email || ''}</span>
                        </div>
                        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                          <strong>{formatCurrency(p.share)}</strong>{' '}
                          <span className="text-muted">({pct}%)</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedExpense.receiptImage && (
                <div>
                  <h4 style={{ margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ImageIcon size={16} />
                    <span>Uploaded Receipt</span>
                  </h4>
                  <img
                    src={`${API_ORIGIN}/uploads/${selectedExpense.receiptImage}`}
                    alt="Expense receipt"
                    style={{
                      maxWidth: '100%',
                      maxHeight: 280,
                      borderRadius: 16,
                      border: '1px solid var(--line)',
                      objectFit: 'contain',
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminExpenses;
