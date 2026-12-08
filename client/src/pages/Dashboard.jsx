// src/pages/Dashboard.jsx
// Personal Finance & Cash Flow Dashboard – 4-Segment Architecture:
//   Hero: Available Balance
//   4 Clickable Segments: Monthly Income | Personal Expenses | Group Expenses | Group Reimbursements
import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { getDashboardSummary } from '../services/dashboardService';
import FinanceChart from '../components/FinanceChart';
import LoadingSpinner from '../components/LoadingSpinner';
import { formatCurrency, formatDate } from '../utils/formatters';
import { getCategoryIcon } from '../utils/categoryIcons';
import { useAuth } from '../context/AuthContext';
import {
  Wallet,
  ReceiptText,
  Users2,
  ArrowDownLeft,
  Scale,
  PlusCircle,
  ArrowRight,
  PieChart,
  History,
  RotateCw,
  ChevronRight,
  X,
  HandCoins,
} from 'lucide-react';
import './Dashboard.css';

const SEGMENT_META = {
  monthlyIncome: {
    key: 'monthlyIncome',
    title: 'Monthly Income',
    shortDesc: 'Your actual income',
    emptyText: 'No income recorded yet.',
    actionLabel: 'Log income',
    actionTo: '/transactions?action=income',
    tone: 'income',
  },
  personalExpenses: {
    key: 'personalExpenses',
    title: 'Personal Expenses',
    shortDesc: 'Your own spending',
    emptyText: 'No personal expenses recorded yet.',
    actionLabel: 'Add personal expense',
    actionTo: '/transactions?action=expense',
    tone: 'personal',
  },
  groupExpenses: {
    key: 'groupExpenses',
    title: 'Group Expenses',
    shortDesc: 'Amount you paid',
    emptyText: 'You have not paid any group expenses yet.',
    actionLabel: 'View groups',
    actionTo: '/groups',
    tone: 'group',
  },
  groupReimbursements: {
    key: 'groupReimbursements',
    title: 'Reimbursements',
    shortDesc: 'Money received back',
    emptyText: 'No reimbursements received from group members yet.',
    actionLabel: 'View settlements',
    actionTo: '/settlement',
    tone: 'reimbursement',
  },
};

function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSegment, setActiveSegment] = useState(null);

  const fetchSummary = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      const res = await getDashboardSummary();
      setSummary(res.data.data);
      setError('');
    } catch (err) {
      console.error('Failed to load dashboard:', err);
      if (!silent) {
        setError('Could not load financial summary. Please check your connection and retry.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();

    const handleRealtimeRefresh = () => fetchSummary({ silent: true });
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchSummary({ silent: true });
      }
    };

    window.addEventListener('settleup:balance-updated', handleRealtimeRefresh);
    window.addEventListener('focus', handleRealtimeRefresh);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('settleup:balance-updated', handleRealtimeRefresh);
      window.removeEventListener('focus', handleRealtimeRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchSummary]);

  if (loading) {
    return <LoadingSpinner fullPage={true} size="lg" />;
  }

  if (error) {
    return (
      <div className="container">
        <div className="form-alert error">
          <span>{error}</span>
          <button className="btn-secondary btn-sm" onClick={() => fetchSummary()} style={{ marginLeft: 'auto' }}>
            <RotateCw size={14} /> Retry
          </button>
        </div>
      </div>
    );
  }

  const {
    monthlyIncome = 0,
    personalExpenses = 0,
    groupExpenses = 0,
    groupReimbursements = 0,
    availableBalance = 0,
    segments = {},
    reimbursementHistory = [],
    totals = {},
    categoryBreakdown = [],
    monthlySummary = [],
    recentTransactions = [],
  } = summary || {};

  const totalGrossOutflow = personalExpenses + groupExpenses;

  let balanceStatus = { text: 'Break Even (₹0)', type: 'neutral' };
  if (availableBalance > 0) {
    balanceStatus = { text: `${formatCurrency(availableBalance)} available to spend`, type: 'positive' };
  } else if (availableBalance < 0) {
    balanceStatus = { text: `${formatCurrency(Math.abs(availableBalance))} over budget`, type: 'negative' };
  }

  const hour = new Date().getHours();
  const timeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const firstName = user?.name?.split(' ')[0] || 'there';

  const getInitials = (name) => {
    if (!name) return 'M';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const segmentCards = [
    {
      ...SEGMENT_META.monthlyIncome,
      amount: monthlyIncome,
      count: segments.monthlyIncome?.count || 0,
      icon: <Wallet size={20} />,
      prefix: '+',
    },
    {
      ...SEGMENT_META.personalExpenses,
      amount: personalExpenses,
      count: segments.personalExpenses?.count || 0,
      icon: <ReceiptText size={20} />,
      prefix: '−',
    },
    {
      ...SEGMENT_META.groupExpenses,
      amount: groupExpenses,
      count: segments.groupExpenses?.count || 0,
      icon: <Users2 size={20} />,
      prefix: '−',
    },
    {
      ...SEGMENT_META.groupReimbursements,
      amount: groupReimbursements,
      count: segments.groupReimbursements?.count || 0,
      icon: <HandCoins size={20} />,
      prefix: '+',
    },
  ];

  const selectedMeta = activeSegment ? SEGMENT_META[activeSegment] : null;
  const selectedItems = activeSegment ? segments[activeSegment]?.items || [] : [];

  const handleToggleSegment = (key) => {
    setActiveSegment((prev) => (prev === key ? null : key));
  };

  return (
    <div className="container">
      {/* Top Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Good {timeOfDay}, {firstName}.<br />
            Here&apos;s where your <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400 }}>money</em> stands
          </h1>
          <p className="page-subtitle">
            Your income, personal spending, group payments, and reimbursements — clearly separated.
          </p>
        </div>

        <div className="header-actions">
          <Link to="/transactions?action=expense" className="btn-primary">
            <PlusCircle size={16} />
            <span>Log Expense</span>
          </Link>
          <Link to="/groups" className="btn-secondary">
            <Users2 size={16} />
            <span>Groups</span>
          </Link>
        </div>
      </div>

      {/* 1. Unified "Your money overview" Card: 2x2 Vibrant Segment Grid + Dark Available Balance */}
      <section className="section-card money-overview-card" aria-label="Your money overview">
        <div className="money-overview-header">
          <h2 className="money-overview-title">Your money overview</h2>
          <span className="money-overview-hint">Click any category to view history</span>
        </div>

        {/* Four Vibrant Clickable Financial Segment Cards (2x2 Grid) */}
        <div className="segments-grid" aria-label="Four financial segments">
          {segmentCards.map((seg) => {
            const isActive = activeSegment === seg.key;
            return (
              <button
                key={seg.key}
                type="button"
                onClick={() => handleToggleSegment(seg.key)}
                className={`segment-card segment-${seg.tone} ${isActive ? 'is-active' : ''}`}
                aria-expanded={isActive}
              >
                <div className="segment-card-top">
                  <span className="segment-card-title">{seg.title}</span>
                  <span className="segment-count-pill">
                    {seg.count} {seg.count === 1 ? 'entry' : 'entries'}
                  </span>
                </div>

                <div className="segment-card-amount">{formatCurrency(seg.amount)}</div>

                <div className="segment-card-bottom">
                  <span className="segment-card-desc">{seg.shortDesc}</span>
                  <span className="segment-view-hint">
                    <span>{isActive ? 'Hide' : 'Details'}</span>
                    <ChevronRight size={14} className={`segment-chevron ${isActive ? 'rotated' : ''}`} />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <hr className="money-overview-divider" />

        {/* Highlighted Dark Available Balance Card */}
        <div className="balance-hero-card" aria-label="Available balance overview">
          <div className="balance-hero-top">
            <div>
              <div className="balance-hero-eyebrow">
                <span>AVAILABLE BALANCE</span>
              </div>
              <div className="balance-hero-amount">{formatCurrency(availableBalance)}</div>
              <p className="balance-hero-formula-text">
                Income − Personal Expenses − Group Expenses + Reimbursements
              </p>
            </div>

            <span className={`hero-status-pill status-${balanceStatus.type}`}>
              {balanceStatus.text}
            </span>
          </div>
        </div>
      </section>

      {/* 2b. Clickable Segment Detail Drawer */}
      {selectedMeta && (
        <section className={`section-card segment-detail-panel panel-${selectedMeta.tone}`} aria-label={`${selectedMeta.title} details`}>
          <div className="segment-detail-header">
            <div>
              <h2 className="segment-detail-title">{selectedMeta.title} History</h2>
              <p className="segment-detail-sub">{selectedMeta.shortDesc}</p>
            </div>
            <div className="segment-detail-actions">
              <Link to={selectedMeta.actionTo} className="btn-secondary btn-sm">
                <span>{selectedMeta.actionLabel}</span>
                <ArrowRight size={14} />
              </Link>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setActiveSegment(null)}
                aria-label="Close segment details"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {selectedItems.length === 0 ? (
            <div className="empty-state compact">
              <p>{selectedMeta.emptyText}</p>
            </div>
          ) : (
            <div className="segment-detail-list">
              {selectedItems.map((item) => (
                <div key={item._id} className="segment-detail-row">
                  <div className="segment-detail-left">
                    <div className={`recent-icon-bubble tone-${selectedMeta.tone}`}>
                      {activeSegment === 'groupReimbursements' ? (
                        <ArrowDownLeft size={16} />
                      ) : (
                        getCategoryIcon(item.category, 16)
                      )}
                    </div>
                    <div className="segment-detail-info">
                      <div className="segment-detail-topline">
                        <span className="segment-detail-name">
                          {activeSegment === 'groupReimbursements'
                            ? item.senderName
                            : item.title || item.category}
                        </span>
                        <span className={`segment-pill pill-${selectedMeta.tone}`}>
                          {activeSegment === 'groupReimbursements'
                            ? item.groupName
                            : activeSegment === 'groupExpenses'
                              ? item.groupName
                              : item.category}
                        </span>
                      </div>
                      <span className="segment-detail-meta">
                        {activeSegment === 'groupReimbursements'
                          ? `Repayment received • ${formatDate(item.date)}`
                          : `${item.description || item.category} • ${formatDate(item.date)}`}
                      </span>
                    </div>
                  </div>

                  <div className="segment-detail-right">
                    <span className={`segment-detail-amount amount-${selectedMeta.tone}`}>
                      {activeSegment === 'monthlyIncome' || activeSegment === 'groupReimbursements' ? '+' : '−'}
                      &nbsp;{formatCurrency(item.amount)}
                    </span>
                    {item.groupId && (
                      <Link
                        to={
                          activeSegment === 'groupReimbursements'
                            ? `/groups/${item.groupId}/settlement`
                            : `/groups/${item.groupId}`
                        }
                        className="detail-group-link"
                      >
                        Open group <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. Dedicated Group Reimbursements History Section */}
      <section className="section-card reimbursement-section" aria-label="Group reimbursements history">
        <div className="card-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <HandCoins size={19} color="var(--green-deep)" />
            <div>
              <span>Group Reimbursements</span>
              <span className="reimbursement-subtitle">
                Money returned by group members — tracked separately from Monthly Income
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span className="total-stat-pill reimbursement-total-pill">
              Total Reimbursed: {formatCurrency(groupReimbursements)}
            </span>
            <Link to="/settlement" className="card-action-link">
              <span>Settlements</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {reimbursementHistory.length === 0 ? (
          <div className="empty-state compact">
            <HandCoins className="empty-state-icon" />
            <p>No group reimbursements received yet.</p>
            <span className="empty-state-sub">
              When a group member pays you back for a shared expense, it appears here separately from your income.
            </span>
          </div>
        ) : (
          <div className="reimbursement-list">
            {reimbursementHistory.map((item) => (
              <div key={item._id} className="reimbursement-row">
                <div className="reimbursement-left">
                  <div className="reimbursement-avatar">{getInitials(item.senderName)}</div>
                  <div className="reimbursement-info">
                    <div className="reimbursement-topline">
                      <strong className="reimbursement-sender">{item.senderName}</strong>
                      <span className="reimbursement-badge">Repayment</span>
                    </div>
                    <span className="reimbursement-meta">
                      <Link to={`/groups/${item.groupId}/settlement`} className="reimbursement-group-link">
                        {item.groupName}
                      </Link>
                      {' • '}
                      {formatDate(item.date)}
                    </span>
                  </div>
                </div>

                <div className="reimbursement-right">
                  <span className="reimbursement-amount">
                    +&nbsp;{formatCurrency(item.amount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Monthly Trend Chart Section */}
      <section className="section-card chart-section-card" aria-label="Monthly cash flow chart">
        <FinanceChart monthlySummary={monthlySummary} totals={totals} />
      </section>

      {/* 5. Two-Column Layout: Expenses by Category & Recent Activity */}
      <div className="dashboard-grid">
        {/* Expenses by Category Breakdown */}
        <section className="section-card" aria-label="Category breakdown">
          <div className="card-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <PieChart size={18} color="var(--accent)" />
              <span>Where it went</span>
            </div>
            <span className="total-stat-pill">
              Total Paid: {formatCurrency(totalGrossOutflow)}
            </span>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="empty-state">
              <PieChart className="empty-state-icon" />
              <p>No expense categories recorded yet.</p>
              <span className="empty-state-sub">
                Personal and group expenses you pay will show up with proportions here.
              </span>
              <Link to="/transactions" className="btn-secondary btn-sm" style={{ marginTop: '1rem' }}>
                <PlusCircle size={14} /> Add an expense
              </Link>
            </div>
          ) : (
            <div className="category-list">
              {categoryBreakdown.map((item) => {
                const percentage = totalGrossOutflow > 0 ? Math.round((item.total / totalGrossOutflow) * 100) : 0;
                return (
                  <div key={item._id} className="category-item">
                    <div className="category-item-header">
                      <div className="category-name-wrapper">
                        <span className="category-icon-bubble">
                          {getCategoryIcon(item._id, 14)}
                        </span>
                        <span className="category-name">{item._id}</span>
                        <span className="category-count">({item.count})</span>
                      </div>
                      <span className="category-amount">
                        <strong>{formatCurrency(item.total)}</strong>
                        <span className="category-pct">{percentage}%</span>
                      </span>
                    </div>
                    <div className="category-progress-track">
                      <div
                        className="category-progress-fill"
                        style={{ width: `${Math.min(percentage, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Activity Feed */}
        <section className="section-card" aria-label="Recent transactions">
          <div className="card-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <History size={18} color="var(--accent)" />
              <span>Latest activity</span>
            </div>
            <Link to="/transactions" className="card-action-link">
              <span>View all</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="empty-state">
              <ReceiptText className="empty-state-icon" />
              <p>No recent activity.</p>
              <span className="empty-state-sub">
                Record income, personal expenses, or group bills to see your latest activity here.
              </span>
              <Link to="/transactions" className="btn-primary btn-sm" style={{ marginTop: '1rem' }}>
                <PlusCircle size={14} /> Record First Transaction
              </Link>
            </div>
          ) : (
            <div className="recent-list">
              {recentTransactions.map((txn) => {
                const isIncome = txn.type === 'income';
                const isReimbursement = txn.type === 'reimbursement' || txn.source === 'reimbursement';
                const isCredit = isIncome || isReimbursement;
                const badgeLabel = isReimbursement
                  ? 'reimbursement'
                  : txn.source === 'group'
                    ? 'group'
                    : txn.type;
                const badgeClass = isReimbursement
                  ? 'badge-reimbursement'
                  : isIncome
                    ? 'badge-income'
                    : 'badge-expense';

                return (
                  <div key={txn._id} className="recent-item">
                    <div className="recent-item-left">
                      <div
                        className={`recent-icon-bubble ${
                          isReimbursement ? 'reimbursement' : isIncome ? 'income' : 'expense'
                        }`}
                      >
                        {isReimbursement ? (
                          <ArrowDownLeft size={16} />
                        ) : (
                          getCategoryIcon(txn.category, 16)
                        )}
                      </div>
                      <div className="recent-item-info">
                        <div className="recent-item-topline">
                          <span className="recent-item-category">{txn.category}</span>
                          <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
                        </div>
                        <span className="recent-item-desc">
                          {txn.description || 'No description'} • {formatDate(txn.date)}
                        </span>
                      </div>
                    </div>

                    <div className="recent-item-right">
                      <span
                        className={`recent-amount ${
                          isCredit ? 'amount-income' : 'amount-expense'
                        }`}
                      >
                        {isCredit ? '+' : '−'}&nbsp;{formatCurrency(txn.amount)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default Dashboard;
