// src/pages/admin/AdminAnalytics.jsx
// Platform Analytics: deep trends, split type distribution, personal expense categories, and activity stream

import { useState, useEffect, useCallback } from 'react';
import { getAdminDashboardStats, getAdminActivity } from '../../services/adminService';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  TrendBarChart,
  DonutDistributionChart,
} from '../../components/admin/AdminCharts';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  BarChart3,
  PieChart,
  Activity,
  Users2,
  FolderKanban,
  ReceiptText,
  Scale,
  RotateCw,
} from 'lucide-react';

function AdminAnalytics({ onToast }) {
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState([]);
  const [activityType, setActivityType] = useState('all');
  const [months, setMonths] = useState(12);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const [statsRes, actRes] = await Promise.all([
        getAdminDashboardStats({ months }),
        getAdminActivity({ limit: 30, type: activityType }),
      ]);
      setStats(statsRes.data.data);
      setActivity(actRes.data.data || []);
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to load analytics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [months, activityType, onToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !stats) {
    return <LoadingSpinner fullPage={false} size="lg" />;
  }

  const charts = stats?.charts || {};
  const splitTypes = charts.splitTypeDistribution || [];
  const categories = charts.personalCategoryBreakdown || [];
  const totalCategoryAmt = categories.reduce((s, c) => s + c.totalAmount, 0);

  return (
    <div>
      <div className="admin-toolbar">
        <div className="admin-toolbar-group">
          <select
            className="admin-select"
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            aria-label="Analytics period"
          >
            <option value={6}>6-Month Window</option>
            <option value={12}>12-Month Window</option>
          </select>

          <select
            className="admin-select"
            value={activityType}
            onChange={(e) => setActivityType(e.target.value)}
            aria-label="Activity filter"
          >
            <option value="all">All Event Types</option>
            <option value="user">User Registrations</option>
            <option value="group">Group Creations</option>
            <option value="expense">Group Expenses</option>
            <option value="settlement">Settlement Payments</option>
          </select>
        </div>

        <button type="button" className="admin-icon-btn" onClick={loadAnalytics} disabled={loading}>
          <RotateCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Group vs Personal Monthly Expense Volume */}
      <div className="admin-grid-2">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">
                <BarChart3 size={17} />
                <span>Group vs Personal Expense Volume</span>
              </h3>
              <p className="admin-panel-subtitle">Monthly comparison in ₹ across SettleUp</p>
            </div>
            <div style={{ display: 'flex', gap: 12, fontSize: 12, fontWeight: 600 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span className="admin-legend-swatch" style={{ background: 'var(--lime)' }} /> Group
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span className="admin-legend-swatch" style={{ background: 'var(--lilac)' }} /> Personal
              </span>
            </div>
          </div>

          <TrendBarChart
            data={charts.expenseActivity || []}
            valueKey="groupAmount"
            secondaryKey="personalAmount"
            primaryLabel="Group"
            secondaryLabel="Personal"
            color="var(--lime)"
            secondaryColor="var(--lilac)"
            formatValue={(v) => formatCurrency(v)}
            emptyMessage="No monthly expense activity recorded yet."
          />
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">
                <PieChart size={17} />
                <span>Group Split Method Distribution</span>
              </h3>
              <p className="admin-panel-subtitle">Equal vs custom share allocations</p>
            </div>
          </div>

          <DonutDistributionChart
            centerValue={String(splitTypes.reduce((s, i) => s + i.count, 0))}
            centerLabel="Group Bills"
            segments={splitTypes.map((s) => ({
              label: s.splitType === 'custom' ? 'Custom Splits' : 'Equal Splits',
              value: s.count,
              displayValue: `${s.count} (${formatCurrency(s.totalAmount)})`,
              color: s.splitType === 'custom' ? '#b9a8f5' : '#d7f26b',
            }))}
          />
        </section>
      </div>

      {/* Category Breakdown + Activity Feed */}
      <div className="admin-grid-2">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">Personal Expense Categories</h3>
              <p className="admin-panel-subtitle">Aggregated across all user personal diaries</p>
            </div>
            <span className="admin-pill role-user">{formatCurrency(totalCategoryAmt)}</span>
          </div>

          {categories.length === 0 ? (
            <div className="admin-empty-box">
              <h4>No personal expenses recorded</h4>
              <p>Categorized user expenses will appear here.</p>
            </div>
          ) : (
            <div className="admin-mini-list">
              {categories.map((cat) => {
                const pct = totalCategoryAmt > 0 ? Math.round((cat.totalAmount / totalCategoryAmt) * 100) : 0;
                return (
                  <div key={cat.category} className="admin-mini-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>
                        <strong>{cat.category}</strong>{' '}
                        <span className="text-muted">({cat.count} txns)</span>
                      </span>
                      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                        <strong>{formatCurrency(cat.totalAmount)}</strong>{' '}
                        <span className="text-muted">({pct}%)</span>
                      </span>
                    </div>
                    <div style={{ height: 7, borderRadius: 99, background: 'var(--surface)', overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, pct)}%`,
                          background: 'var(--green-deep)',
                          borderRadius: 99,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <div>
              <h3 className="admin-panel-title">
                <Activity size={17} />
                <span>Audit Activity Stream</span>
              </h3>
              <p className="admin-panel-subtitle">Chronological events from MongoDB collections</p>
            </div>
          </div>

          {activity.length === 0 ? (
            <div className="admin-empty-box">
              <h4>No matching events</h4>
              <p>Try switching the event filter above.</p>
            </div>
          ) : (
            <div className="admin-activity-list" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {activity.map((ev) => (
                <div key={ev.id} className="admin-activity-item">
                  <div className="admin-activity-left">
                    <div className={`admin-activity-dot ${ev.type}`}>
                      {ev.type === 'user' && <Users2 size={15} />}
                      {ev.type === 'group' && <FolderKanban size={15} />}
                      {ev.type === 'expense' && <ReceiptText size={15} />}
                      {ev.type === 'settlement' && <Scale size={15} />}
                    </div>
                    <div>
                      <span className="admin-cell-primary">{ev.title}</span>
                      <span className="admin-cell-secondary">
                        {ev.subtitle} • {formatDate(ev.timestamp)}
                      </span>
                    </div>
                  </div>
                  {ev.amount !== undefined ? (
                    <strong>{formatCurrency(ev.amount)}</strong>
                  ) : (
                    <span className="admin-pill role-user">{ev.meta}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default AdminAnalytics;
