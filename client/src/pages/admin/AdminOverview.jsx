// src/pages/admin/AdminOverview.jsx
// Admin Overview: 6 live KPI cards, 4 interactive charts, top groups & recent platform activity

import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { getAdminDashboardStats, getAdminActivity } from '../../services/adminService';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  TrendBarChart,
  ExpenseAreaLineChart,
  DonutDistributionChart,
} from '../../components/admin/AdminCharts';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  Users2,
  FolderKanban,
  ReceiptText,
  Scale,
  Clock,
  IndianRupee,
  RotateCw,
  ArrowRight,
  Activity,
  TrendingUp,
} from 'lucide-react';

function AdminOverview({ onToast }) {
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState([]);
  const [months, setMonths] = useState(6);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [statsRes, actRes] = await Promise.all([
        getAdminDashboardStats({ months }),
        getAdminActivity({ limit: 8 }),
      ]);
      setStats(statsRes.data.data);
      setActivity(actRes.data.data || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load admin dashboard metrics.';
      setError(msg);
      onToast?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [months, onToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading && !stats) {
    return <LoadingSpinner fullPage={false} size="lg" />;
  }

  const kpis = stats?.kpis || {};
  const charts = stats?.charts || {};
  const settlementDist = charts.settlementDistribution || {};

  return (
    <div>
      {error && (
        <div className="admin-error-banner">
          <span>{error}</span>
          <button type="button" className="admin-icon-btn" onClick={loadOverview}>
            <RotateCw size={14} /> Retry
          </button>
        </div>
      )}

      {/* Action Bar */}
      <div className="admin-toolbar" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="admin-pill role-user">Live MongoDB Metrics</span>
          <span className="text-muted" style={{ fontSize: 13 }}>
            {kpis.activeUsers || 0} active users • {kpis.activeGroups || 0} active groups
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <select
            className="admin-select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            aria-label="Chart timeframe"
          >
            <option value={6}>Last 6 months</option>
            <option value={12}>Last 12 months</option>
          </select>

          <button
            type="button"
            className="admin-icon-btn"
            onClick={loadOverview}
            disabled={loading}
          >
            <RotateCw size={14} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* 6 Required KPI Cards */}
      <section className="admin-kpi-grid" aria-label="Admin KPI Metrics">
        <div className="admin-kpi-card accent-dark">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Total Registered Users</span>
            <div className="admin-kpi-icon">
              <Users2 size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{kpis.totalUsers ?? 0}</div>
          <div className="admin-kpi-sub">
            {kpis.activeUsers ?? 0} active • {kpis.inactiveUsers ?? 0} deactivated • {kpis.adminCount ?? 0} admin
          </div>
        </div>

        <div className="admin-kpi-card accent-lime">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Total Groups Created</span>
            <div className="admin-kpi-icon">
              <FolderKanban size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{kpis.totalGroups ?? 0}</div>
          <div className="admin-kpi-sub">
            {kpis.activeGroups ?? 0} with recorded group expenses
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Total Expenses Recorded</span>
            <div className="admin-kpi-icon">
              <ReceiptText size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{kpis.totalExpensesRecorded ?? 0}</div>
          <div className="admin-kpi-sub">
            Group bills • +{kpis.personalExpenseCount ?? 0} personal expenses
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Total Settlements</span>
            <div className="admin-kpi-icon">
              <Scale size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{kpis.totalSettlements ?? 0}</div>
          <div className="admin-kpi-sub">
            {kpis.completedSettlements ?? 0} completed ({formatCurrency(kpis.completedSettlementsAmount || 0)})
          </div>
        </div>

        <div className="admin-kpi-card accent-pink">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Pending Settlements</span>
            <div className="admin-kpi-icon">
              <Clock size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{kpis.pendingSettlements ?? 0}</div>
          <div className="admin-kpi-sub">
            Outstanding: {formatCurrency(kpis.pendingSettlementsAmount || 0)}
          </div>
        </div>

        <div className="admin-kpi-card">
          <div className="admin-kpi-top">
            <span className="admin-kpi-label">Total Expense Amount</span>
            <div className="admin-kpi-icon">
              <IndianRupee size={18} />
            </div>
          </div>
          <div className="admin-kpi-value">{formatCurrency(kpis.totalExpenseAmount || 0)}</div>
          <div className="admin-kpi-sub">
            +{formatCurrency(kpis.personalExpenseAmount || 0)} in personal diary
          </div>
        </div>
      </section>

      {/* Interactive Visualizations Row 1 */}
      <div className="admin-grid-2">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">User Registration Trends</h3>
              <p className="admin-panel-subtitle">New accounts created per month</p>
            </div>
            <Link to="/admin/users" className="admin-icon-btn">
              <span>Manage Users</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          <TrendBarChart
            data={charts.userGrowth || []}
            valueKey="users"
            primaryLabel="Registrations"
            color="var(--lilac)"
            emptyMessage="No user registrations found in this period."
          />
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">Group Creation Statistics</h3>
              <p className="admin-panel-subtitle">New bill-splitting groups created monthly</p>
            </div>
            <Link to="/admin/groups" className="admin-icon-btn">
              <span>View Groups</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          <TrendBarChart
            data={charts.groupCreationTrends || []}
            valueKey="groups"
            primaryLabel="Groups Created"
            color="var(--lime)"
            emptyMessage="No groups created in this period."
          />
        </section>
      </div>

      {/* Interactive Visualizations Row 2 */}
      <div className="admin-grid-2">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">Expense Activity Over Time</h3>
              <p className="admin-panel-subtitle">Combined group & personal expense volume (₹)</p>
            </div>
            <Link to="/admin/expenses" className="admin-icon-btn">
              <span>Inspect Expenses</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          <ExpenseAreaLineChart data={charts.expenseActivity || []} />
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">Settlement Status Distribution</h3>
              <p className="admin-panel-subtitle">Completed payments vs pending balances</p>
            </div>
            <Link to="/admin/settlements" className="admin-icon-btn">
              <span>View Settlements</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          <DonutDistributionChart
            centerValue={String(kpis.totalSettlements ?? 0)}
            centerLabel="Settlements"
            segments={[
              {
                label: 'Completed Payments',
                value: settlementDist.completedCount || 0,
                displayValue: `${settlementDist.completedCount || 0} (${formatCurrency(settlementDist.completedAmount || 0)})`,
                color: '#1F6B4F',
              },
              {
                label: 'Pending Repayments',
                value: settlementDist.pendingCount || 0,
                displayValue: `${settlementDist.pendingCount || 0} (${formatCurrency(settlementDist.pendingAmount || 0)})`,
                color: '#ff6b5b',
              },
            ]}
          />
        </section>
      </div>

      {/* Bottom Row: Top Groups & Recent Activity */}
      <div className="admin-grid-2">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">
                <TrendingUp size={17} />
                <span>Top Groups by Volume</span>
              </h3>
              <p className="admin-panel-subtitle">Highest shared expense totals across SettleUp</p>
            </div>
          </div>

          {!charts.topGroups || charts.topGroups.length === 0 ? (
            <div className="admin-empty-box">
              <h4>No group expenses yet</h4>
              <p>Groups with recorded expenses will rank here.</p>
            </div>
          ) : (
            <div className="admin-mini-list">
              {charts.topGroups.map((g) => (
                <div key={g._id} className="admin-mini-item">
                  <div>
                    <span className="admin-cell-primary">{g.name}</span>
                    <span className="admin-cell-secondary">
                      {g.membersCount} members • {g.expenseCount} expenses
                    </span>
                  </div>
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(g.totalAmount)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">
                <Activity size={17} />
                <span>Recent Platform Activity</span>
              </h3>
              <p className="admin-panel-subtitle">Latest signups, groups, bills, and payments</p>
            </div>
            <Link to="/admin/analytics" className="admin-icon-btn">
              <span>Full Log</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          {activity.length === 0 ? (
            <div className="admin-empty-box">
              <h4>No activity recorded yet</h4>
              <p>Events will appear here as users interact with SettleUp.</p>
            </div>
          ) : (
            <div className="admin-activity-list">
              {activity.map((ev) => (
                <div key={ev.id} className="admin-activity-item">
                  <div className="admin-activity-left">
                    <div className={`admin-activity-dot ${ev.type}`}>
                      {ev.type === 'user' && <Users2 size={15} />}
                      {ev.type === 'group' && <FolderKanban size={15} />}
                      {ev.type === 'expense' && <ReceiptText size={15} />}
                      {ev.type === 'settlement' && <Scale size={15} />}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <span className="admin-cell-primary">{ev.title}</span>
                      <span className="admin-cell-secondary">
                        {ev.subtitle} • {formatDate(ev.timestamp)}
                      </span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    {ev.amount !== undefined ? (
                      <strong style={{ fontSize: 13 }}>{formatCurrency(ev.amount)}</strong>
                    ) : (
                      <span className="admin-pill role-user">{ev.meta}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminOverview;
