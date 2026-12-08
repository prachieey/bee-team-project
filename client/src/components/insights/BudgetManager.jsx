// src/components/insights/BudgetManager.jsx
// Monthly Overall & Category Budget CRUD with real-time usage bars and warning indicators

import { useState } from 'react';
import { EXPENSE_CATEGORY_OPTIONS, getCategoryIcon } from '../../utils/categoryIcons';
import { formatCurrency } from '../../utils/formatters';
import ConfirmModal from '../ConfirmModal';
import {
  PlusCircle,
  Pencil,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  Wallet,
} from 'lucide-react';

const BUDGET_CATEGORY_CHOICES = ['Overall', ...EXPENSE_CATEGORY_OPTIONS];

function BudgetManager({
  month,
  monthLabel,
  budgets = [],
  onCreateBudget,
  onUpdateBudget,
  onDeleteBudget,
  isSaving = false,
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingBudget, setEditingBudget] = useState(null);
  const [category, setCategory] = useState('Overall');
  const [limitAmount, setLimitAmount] = useState('');
  const [alertThreshold, setAlertThreshold] = useState('80');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const openCreate = () => {
    setEditingBudget(null);
    const usedCats = new Set(budgets.map((b) => b.category));
    const firstAvailable = BUDGET_CATEGORY_CHOICES.find((c) => !usedCats.has(c)) || 'Overall';
    setCategory(firstAvailable);
    setLimitAmount('');
    setAlertThreshold('80');
    setNotes('');
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (b) => {
    setEditingBudget(b);
    setCategory(b.category);
    setLimitAmount(String(b.limitAmount));
    setAlertThreshold(String(b.alertThreshold || 80));
    setNotes(b.notes || '');
    setFormError('');
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    const numLimit = Number(limitAmount);
    const numThreshold = Number(alertThreshold);
    if (!limitAmount || isNaN(numLimit) || numLimit < 1) {
      setFormError('Budget limit must be at least ₹1.');
      return;
    }
    if (isNaN(numThreshold) || numThreshold < 50 || numThreshold > 100) {
      setFormError('Warning threshold must be between 50% and 100%.');
      return;
    }

    const ok = editingBudget
      ? await onUpdateBudget(editingBudget._id, {
          limitAmount: numLimit,
          alertThreshold: numThreshold,
          notes: notes.trim(),
        })
      : await onCreateBudget({
          month,
          category,
          limitAmount: numLimit,
          alertThreshold: numThreshold,
          notes: notes.trim(),
        });

    if (ok) {
      setShowForm(false);
      setEditingBudget(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDeleteBudget(deleteTarget._id);
    setDeleteTarget(null);
  };

  return (
    <section className="section-card insights-section" aria-label="Monthly Budgets">
      <div className="insights-section-header">
        <div>
          <h2 className="insights-section-title">Monthly Budgets ({monthLabel})</h2>
          <p className="insights-section-sub">
            Track overall and category spending caps across personal + shared group expenses.
          </p>
        </div>

        <button type="button" className="btn-primary btn-sm" onClick={openCreate}>
          <PlusCircle size={15} />
          <span>Add Budget</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="insights-inline-form">
          <div className="insights-form-header">
            <strong>{editingBudget ? `Edit ${editingBudget.category} Budget` : `New Budget for ${monthLabel}`}</strong>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                setShowForm(false);
                setEditingBudget(null);
              }}
              aria-label="Close budget form"
            >
              <X size={15} />
            </button>
          </div>

          {formError && <div className="form-alert error">{formError}</div>}

          <div className="insights-form-grid">
            <div className="form-group">
              <label htmlFor="budget-category">Category</label>
              <select
                id="budget-category"
                value={category}
                disabled={Boolean(editingBudget)}
                onChange={(e) => setCategory(e.target.value)}
              >
                {BUDGET_CATEGORY_CHOICES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'Overall' ? 'Overall Monthly Budget' : cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="budget-limit">Monthly Limit (₹)</label>
              <input
                id="budget-limit"
                type="number"
                min="1"
                step="1"
                placeholder="e.g. 5000"
                value={limitAmount}
                onChange={(e) => setLimitAmount(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="budget-threshold">Warning Alert At (%)</label>
              <input
                id="budget-threshold"
                type="number"
                min="50"
                max="100"
                value={alertThreshold}
                onChange={(e) => setAlertThreshold(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="budget-notes">Note (optional)</label>
              <input
                id="budget-notes"
                type="text"
                placeholder="e.g. Dining & coffee cap"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 14 }}>
            <button type="submit" className="btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : editingBudget ? 'Save Changes' : 'Create Budget'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setShowForm(false);
                setEditingBudget(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {budgets.length === 0 ? (
        <div className="insights-empty-inline">
          <Wallet size={26} />
          <h4>No budgets set for {monthLabel}</h4>
          <p>Set an overall monthly cap or category limits like Food or Shopping to monitor your pace.</p>
        </div>
      ) : (
        <div className="insights-budgets-grid">
          {budgets.map((b) => {
            const isExceeded = b.status === 'exceeded';
            const isWarning = b.status === 'warning';
            const barWidth = Math.min(100, b.percentageUsed);

            return (
              <div key={b._id} className={`insights-budget-card status-${b.status}`}>
                <div className="insights-budget-top">
                  <div className="insights-budget-title">
                    <span className="insights-cat-icon">
                      {b.category === 'Overall' ? <Wallet size={15} /> : getCategoryIcon(b.category, 15)}
                    </span>
                    <div>
                      <strong>{b.category === 'Overall' ? 'Overall Monthly' : b.category}</strong>
                      {b.notes && <span className="insights-budget-note">{b.notes}</span>}
                    </div>
                  </div>

                  <div className="insights-budget-actions">
                    <button
                      type="button"
                      className="insights-mini-btn"
                      onClick={() => openEdit(b)}
                      title="Edit budget"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="insights-mini-btn danger"
                      onClick={() => setDeleteTarget(b)}
                      title="Delete budget"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="insights-budget-nums">
                  <span>
                    Spent: <strong>{formatCurrency(b.spentAmount)}</strong>
                  </span>
                  <span>
                    Limit: <strong>{formatCurrency(b.limitAmount)}</strong>
                  </span>
                </div>

                <div className="insights-progress-track">
                  <div
                    className={`insights-progress-fill status-${b.status}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>

                <div className="insights-budget-footer">
                  <span className={`insights-status-pill status-${b.status}`}>
                    {isExceeded || isWarning ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                    {isExceeded
                      ? `Exceeded by ${formatCurrency(b.overspentAmount)}`
                      : `Remaining: ${formatCurrency(b.remainingAmount)}`}
                  </span>
                  <span className="insights-pct-text">{b.percentageUsed}% used</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Budget?"
        message={`Remove the ${deleteTarget?.category} budget (${formatCurrency(deleteTarget?.limitAmount || 0)}) for ${monthLabel}?`}
        confirmText="Delete Budget"
        isDanger={true}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default BudgetManager;
