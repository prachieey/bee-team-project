// src/pages/FinancialInsights.jsx
// Financial Insights: monthly personal + group-share tracking, category breakdown, budgets, savings goals & suggestions

import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  getInsightsSummary,
  getInsightsCategories,
  getInsightsTrends,
  getInsightsSuggestions,
  getBudgets,
  createBudget,
  updateBudget,
  deleteBudget,
  getSavingsGoals,
  createSavingsGoal,
  updateSavingsGoal,
  addGoalContribution,
  deleteSavingsGoal,
} from '../services/financialInsightsService';
import LoadingSpinner from '../components/LoadingSpinner';
import { MonthlyTrendChart, CategoryBreakdownPanel } from '../components/insights/InsightsCharts';
import BudgetManager from '../components/insights/BudgetManager';
import SavingsGoalsManager from '../components/insights/SavingsGoalsManager';
import SuggestionsPanel from '../components/insights/SuggestionsPanel';
import { formatCurrency } from '../utils/formatters';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Wallet,
  Users2,
  ReceiptText,
  TrendingUp,
  TrendingDown,
  Award,
  RotateCw,
  PlusCircle,
} from 'lucide-react';
import './FinancialInsights.css';

function getDefaultMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function FinancialInsights({ onToast }) {
  const [month, setMonth] = useState(getDefaultMonthKey);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [summaryData, setSummaryData] = useState(null);
  const [categoriesData, setCategoriesData] = useState(null);
  const [trends, setTrends] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [goals, setGoals] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadAllInsights = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [sumRes, catRes, trendRes, sugRes, budRes, goalRes] = await Promise.all([
        getInsightsSummary(month),
        getInsightsCategories(month),
        getInsightsTrends(month, 6),
        getInsightsSuggestions(month),
        getBudgets(month),
        getSavingsGoals(month),
      ]);
      setSummaryData(sumRes.data.data);
      setCategoriesData(catRes.data.data);
      setTrends(trendRes.data.data?.trends || []);
      setSuggestions(sugRes.data.data?.suggestions || []);
      setBudgets(budRes.data.data || []);
      setGoals(goalRes.data.data || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Could not load financial insights.';
      setError(msg);
      onToast?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [month, onToast]);

  useEffect(() => {
    loadAllInsights();
  }, [loadAllInsights]);

  // Budget Handlers
  const handleCreateBudget = async (payload) => {
    setSaving(true);
    try {
      await createBudget(payload);
      onToast?.('Budget created.', 'success');
      await loadAllInsights();
      return true;
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to create budget.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateBudget = async (id, payload) => {
    setSaving(true);
    try {
      await updateBudget(id, payload);
      onToast?.('Budget updated.', 'success');
      await loadAllInsights();
      return true;
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to update budget.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBudget = async (id) => {
    setSaving(true);
    try {
      await deleteBudget(id);
      onToast?.('Budget deleted.', 'info');
      await loadAllInsights();
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to delete budget.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Savings Goal Handlers
  const handleCreateGoal = async (payload) => {
    setSaving(true);
    try {
      await createSavingsGoal(payload);
      onToast?.('Savings goal created.', 'success');
      await loadAllInsights();
      return true;
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to create savings goal.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateGoal = async (id, payload) => {
    setSaving(true);
    try {
      await updateSavingsGoal(id, payload);
      onToast?.('Savings goal updated.', 'success');
      await loadAllInsights();
      return true;
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to update savings goal.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddContribution = async (id, payload) => {
    setSaving(true);
    try {
      await addGoalContribution(id, payload);
      onToast?.('Contribution recorded!', 'success');
      await loadAllInsights();
      return true;
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to add contribution.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGoal = async (id) => {
    setSaving(true);
    try {
      await deleteSavingsGoal(id);
      onToast?.('Savings goal deleted.', 'info');
      await loadAllInsights();
    } catch (err) {
      onToast?.(err.response?.data?.message || 'Failed to delete savings goal.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !summaryData) {
    return <LoadingSpinner fullPage={true} size="lg" />;
  }

  const summary = summaryData?.summary || {};
  const monthLabel = summaryData?.label || month;
  const categories = categoriesData?.categories || [];
  const visibleCategories =
    selectedCategory === 'All'
      ? categories
      : categories.filter((c) => c.category === selectedCategory);

  const pctChange = summary.percentageChange;

  return (
    <div className="container">
      {/* Page Header & Month Selector */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            Financial <em style={{ fontFamily: 'var(--font-serif)', fontWeight: 400 }}>insights</em>
          </h1>
          <p className="page-subtitle">
            Personal spend, shared group shares, budgets & goals for <strong>{monthLabel}</strong>
          </p>
        </div>

        <div className="insights-month-controls">
          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>

          <div className="insights-month-input-wrap">
            <Calendar size={15} />
            <input
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) {
                  setMonth(e.target.value);
                  setSelectedCategory('All');
                }
              }}
              aria-label="Select month"
            />
          </div>

          <button
            type="button"
            className="btn-ghost btn-sm"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>

          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={loadAllInsights}
            disabled={loading}
          >
            <RotateCw size={14} />
            <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="form-alert error" style={{ marginBottom: 20 }}>
          <span>{error}</span>
        </div>
      )}

      {/* 1. Overview KPI Cards */}
      <section className="insights-kpi-grid" aria-label="Monthly expense overview">
        <div className="insights-kpi-card dark">
          <div className="insights-kpi-top">
            <span>Combined Monthly Spending</span>
            <Wallet size={18} />
          </div>
          <div className="insights-kpi-value">{formatCurrency(summary.combinedSpending || 0)}</div>
          <div className="insights-kpi-sub">
            {pctChange === null ? (
              <span>vs {formatCurrency(summary.previousMonthSpending || 0)} in {summary.previousMonthLabel}</span>
            ) : (
              <span className="insights-mom-inline">
                {pctChange > 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                {pctChange > 0 ? `+${pctChange}%` : `${pctChange}%`} vs {summary.previousMonthLabel} ({formatCurrency(summary.previousMonthSpending || 0)})
              </span>
            )}
          </div>
        </div>

        <div className="insights-kpi-card lime">
          <div className="insights-kpi-top">
            <span>Personal Spending</span>
            <ReceiptText size={18} />
          </div>
          <div className="insights-kpi-value">{formatCurrency(summary.personalSpending || 0)}</div>
          <div className="insights-kpi-sub">
            {summary.personalCount || 0} personal expense{summary.personalCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="insights-kpi-card">
          <div className="insights-kpi-top">
            <span>Allocated Group Share</span>
            <Users2 size={18} />
          </div>
          <div className="insights-kpi-value">{formatCurrency(summary.groupShareSpending || 0)}</div>
          <div className="insights-kpi-sub">
            {summary.groupShareCount || 0} shared bill{summary.groupShareCount === 1 ? '' : 's'} • Paid out of pocket: {formatCurrency(summary.groupPaidOutOfPocket || 0)}
          </div>
        </div>

        <div className="insights-kpi-card pink">
          <div className="insights-kpi-top">
            <span>Highest-Spending Category</span>
            <Award size={18} />
          </div>
          <div className="insights-kpi-value">
            {summary.highestCategory ? summary.highestCategory.category : '—'}
          </div>
          <div className="insights-kpi-sub">
            {summary.highestCategory
              ? `${formatCurrency(summary.highestCategory.totalAmount)} (${summary.highestCategory.percentage}% of total)`
              : 'No expenses in this month yet'}
          </div>
        </div>
      </section>

      {/* Empty guidance banner when user has zero expenses in selected month */}
      {summary.combinedSpending === 0 && (
        <div className="section-card insights-zero-banner">
          <div>
            <strong>No expenses recorded for {monthLabel}</strong>
            <p className="text-muted" style={{ margin: '4px 0 0', fontSize: 14 }}>
              Log a personal expense or split a group bill to see live spending proportions, budget alerts, and suggestions.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Link to="/transactions?action=expense" className="btn-primary btn-sm">
              <PlusCircle size={14} /> Log Expense
            </Link>
            <Link to="/groups" className="btn-secondary btn-sm">
              <Users2 size={14} /> View Groups
            </Link>
          </div>
        </div>
      )}

      {/* 2. Trend & Category Breakdown Grid */}
      <div className="insights-charts-grid">
        <section className="section-card insights-section" aria-label="Monthly spending trend">
          <div className="insights-section-header">
            <div>
              <h2 className="insights-section-title">Monthly Expense Trend</h2>
              <p className="insights-section-sub">6-month personal vs allocated group share spending</p>
            </div>
          </div>
          <MonthlyTrendChart trends={trends} />
        </section>

        <section className="section-card insights-section" aria-label="Category breakdown">
          <div className="insights-section-header">
            <div>
              <h2 className="insights-section-title">Category Breakdown</h2>
              <p className="insights-section-sub">Personal + group share per category with MoM comparison</p>
            </div>

            {categories.length > 0 && (
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="insights-cat-select"
                aria-label="Filter category breakdown"
              >
                <option value="All">All Categories</option>
                {categories.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category}
                  </option>
                ))}
              </select>
            )}
          </div>

          <CategoryBreakdownPanel
            categories={visibleCategories}
            combinedSpending={summary.combinedSpending || 0}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
          />
        </section>
      </div>

      {/* 3. Personalized Financial Suggestions */}
      <SuggestionsPanel suggestions={suggestions} monthLabel={monthLabel} />

      {/* 4. Monthly Budgets */}
      <BudgetManager
        month={month}
        monthLabel={monthLabel}
        budgets={budgets}
        onCreateBudget={handleCreateBudget}
        onUpdateBudget={handleUpdateBudget}
        onDeleteBudget={handleDeleteBudget}
        isSaving={saving}
      />

      {/* 5. Savings Goals */}
      <SavingsGoalsManager
        goals={goals}
        onCreateGoal={handleCreateGoal}
        onUpdateGoal={handleUpdateGoal}
        onAddContribution={handleAddContribution}
        onDeleteGoal={handleDeleteGoal}
        isSaving={saving}
      />
    </div>
  );
}

export default FinancialInsights;
