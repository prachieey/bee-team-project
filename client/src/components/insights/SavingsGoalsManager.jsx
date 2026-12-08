// src/components/insights/SavingsGoalsManager.jsx
// Savings Goals CRUD, contribution recording, suggested monthly contribution & optional income savings-rate analysis

import { useState } from 'react';
import { formatCurrency, formatDate } from '../../utils/formatters';
import ConfirmModal from '../ConfirmModal';
import {
  Target,
  PlusCircle,
  Coins,
  Pencil,
  Trash2,
  CheckCircle2,
  X,
} from 'lucide-react';

function SavingsGoalsManager({
  goals = [],
  onCreateGoal,
  onUpdateGoal,
  onAddContribution,
  onDeleteGoal,
  isSaving = false,
}) {
  const [showGoalForm, setShowGoalForm] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [initialSavedAmount, setInitialSavedAmount] = useState('');
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [formError, setFormError] = useState('');

  // Contribution modal state
  const [contribGoal, setContribGoal] = useState(null);
  const [contribAmount, setContribAmount] = useState('');
  const [contribNote, setContribNote] = useState('');
  const [contribError, setContribError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);

  const openCreate = () => {
    setEditingGoal(null);
    setName('');
    setTargetAmount('');
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    setTargetDate(d.toISOString().split('T')[0]);
    setInitialSavedAmount('');
    setMonthlyIncome('');
    setFormError('');
    setShowGoalForm(true);
  };

  const openEdit = (g) => {
    setEditingGoal(g);
    setName(g.name);
    setTargetAmount(String(g.targetAmount));
    setTargetDate(g.targetDate ? g.targetDate.split('T')[0] : '');
    setInitialSavedAmount('');
    setMonthlyIncome(g.monthlyIncome ? String(g.monthlyIncome) : '');
    setFormError('');
    setShowGoalForm(true);
  };

  const handleGoalSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim() || name.trim().length < 2) {
      setFormError('Goal name must be at least 2 characters.');
      return;
    }
    const numTarget = Number(targetAmount);
    if (!targetAmount || isNaN(numTarget) || numTarget < 1) {
      setFormError('Target amount must be at least ₹1.');
      return;
    }
    if (!targetDate) {
      setFormError('Target date is required.');
      return;
    }
    const numInitial = initialSavedAmount ? Number(initialSavedAmount) : 0;
    if (isNaN(numInitial) || numInitial < 0) {
      setFormError('Initial saved amount cannot be negative.');
      return;
    }
    const numIncome = monthlyIncome !== '' ? Number(monthlyIncome) : null;
    if (numIncome !== null && (isNaN(numIncome) || numIncome < 0)) {
      setFormError('Monthly income must be 0 or greater.');
      return;
    }

    const ok = editingGoal
      ? await onUpdateGoal(editingGoal._id, {
          name: name.trim(),
          targetAmount: numTarget,
          targetDate,
          monthlyIncome: numIncome,
        })
      : await onCreateGoal({
          name: name.trim(),
          targetAmount: numTarget,
          targetDate,
          initialSavedAmount: numInitial,
          monthlyIncome: numIncome,
        });

    if (ok) {
      setShowGoalForm(false);
      setEditingGoal(null);
    }
  };

  const handleContributionSubmit = async (e) => {
    e.preventDefault();
    setContribError('');
    const num = Number(contribAmount);
    if (!contribAmount || isNaN(num) || num <= 0) {
      setContribError('Contribution must be greater than ₹0.');
      return;
    }
    const ok = await onAddContribution(contribGoal._id, {
      amount: num,
      note: contribNote.trim(),
    });
    if (ok) {
      setContribGoal(null);
      setContribAmount('');
      setContribNote('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await onDeleteGoal(deleteTarget._id);
    setDeleteTarget(null);
  };

  return (
    <section className="section-card insights-section" aria-label="Savings Goals">
      <div className="insights-section-header">
        <div>
          <h2 className="insights-section-title">Savings Goals</h2>
          <p className="insights-section-sub">
            Track target milestones, record deposits, and see the monthly pace required.
          </p>
        </div>

        <button type="button" className="btn-primary btn-sm" onClick={openCreate}>
          <PlusCircle size={15} />
          <span>New Goal</span>
        </button>
      </div>

      {showGoalForm && (
        <form onSubmit={handleGoalSubmit} className="insights-inline-form">
          <div className="insights-form-header">
            <strong>{editingGoal ? `Edit "${editingGoal.name}"` : 'Create Savings Goal'}</strong>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                setShowGoalForm(false);
                setEditingGoal(null);
              }}
              aria-label="Close goal form"
            >
              <X size={15} />
            </button>
          </div>

          {formError && <div className="form-alert error">{formError}</div>}

          <div className="insights-form-grid">
            <div className="form-group">
              <label htmlFor="goal-name">Goal Name</label>
              <input
                id="goal-name"
                type="text"
                placeholder="e.g. New Laptop, Emergency Fund"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="goal-target">Target Amount (₹)</label>
              <input
                id="goal-target"
                type="number"
                min="1"
                step="1"
                placeholder="60000"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="goal-date">Target Date</label>
              <input
                id="goal-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>

            {!editingGoal && (
              <div className="form-group">
                <label htmlFor="goal-initial">Already Saved (₹, optional)</label>
                <input
                  id="goal-initial"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={initialSavedAmount}
                  onChange={(e) => setInitialSavedAmount(e.target.value)}
                />
              </div>
            )}

            <div className="form-group">
              <label htmlFor="goal-income">Monthly Income (₹, optional)</label>
              <input
                id="goal-income"
                type="number"
                min="0"
                step="1"
                placeholder="For savings-rate %"
                value={monthlyIncome}
                onChange={(e) => setMonthlyIncome(e.target.value)}
              />
            </div>
          </div>

          <div className="form-actions" style={{ marginTop: 14 }}>
            <button type="submit" className="btn-primary btn-sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : editingGoal ? 'Save Changes' : 'Create Goal'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setShowGoalForm(false);
                setEditingGoal(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {goals.length === 0 ? (
        <div className="insights-empty-inline">
          <Target size={26} />
          <h4>No savings goals created yet</h4>
          <p>Create a goal like "New Laptop" or "Goa Trip Fund" to calculate how much to set aside each month.</p>
        </div>
      ) : (
        <div className="insights-goals-grid">
          {goals.map((g) => (
            <div key={g._id} className={`insights-goal-card ${g.isCompleted ? 'completed' : ''}`}>
              <div className="insights-budget-top">
                <div className="insights-budget-title">
                  <span className="insights-cat-icon">
                    {g.isCompleted ? <CheckCircle2 size={15} /> : <Target size={15} />}
                  </span>
                  <div>
                    <strong>{g.name}</strong>
                    <span className="insights-budget-note">
                      Target by {formatDate(g.targetDate)}
                      {g.monthsRemaining > 0 && !g.isCompleted ? ` (${g.monthsRemaining} mo left)` : ''}
                    </span>
                  </div>
                </div>

                <div className="insights-budget-actions">
                  <button
                    type="button"
                    className="insights-mini-btn"
                    onClick={() => openEdit(g)}
                    title="Edit goal"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className="insights-mini-btn danger"
                    onClick={() => setDeleteTarget(g)}
                    title="Delete goal"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div className="insights-goal-amounts">
                <div>
                  <span className="goal-lbl">Saved</span>
                  <strong>{formatCurrency(g.savedAmount)}</strong>
                </div>
                <div>
                  <span className="goal-lbl">Remaining</span>
                  <strong>{formatCurrency(g.remainingAmount)}</strong>
                </div>
                <div>
                  <span className="goal-lbl">Target</span>
                  <strong>{formatCurrency(g.targetAmount)}</strong>
                </div>
              </div>

              <div className="insights-progress-track">
                <div
                  className={`insights-progress-fill ${g.isCompleted ? 'status-on_track' : 'goal-fill'}`}
                  style={{ width: `${g.progressPercentage}%` }}
                />
              </div>

              <div className="insights-goal-footer">
                <div>
                  <span className="insights-pct-text">{g.progressPercentage}% complete</span>
                  {!g.isCompleted && (
                    <span className="insights-goal-pace">
                      Suggested: <strong>{formatCurrency(g.suggestedMonthlyContribution)}/mo</strong>
                      {g.requiredIncomeSharePercent !== null && (
                        <> ({g.requiredIncomeSharePercent}% of income)</>
                      )}
                    </span>
                  )}
                </div>

                {!g.isCompleted && (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      setContribGoal(g);
                      setContribAmount('');
                      setContribNote('');
                      setContribError('');
                    }}
                  >
                    <Coins size={14} />
                    <span>Add Deposit</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Record Contribution Modal */}
      {contribGoal && (
        <div className="modal-backdrop" onClick={() => setContribGoal(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="modal-header">
              <h3 className="modal-title">Record Savings Deposit</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setContribGoal(null)}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-muted" style={{ margin: '0 0 14px', fontSize: 14 }}>
              Goal: <strong>{contribGoal.name}</strong> ({formatCurrency(contribGoal.remainingAmount)} remaining)
            </p>
            {contribError && <div className="form-alert error">{contribError}</div>}

            <form onSubmit={handleContributionSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-group">
                <label htmlFor="contrib-amount">Deposit Amount (₹)</label>
                <input
                  id="contrib-amount"
                  type="number"
                  min="1"
                  step="0.01"
                  placeholder="e.g. 5000"
                  value={contribAmount}
                  onChange={(e) => setContribAmount(e.target.value)}
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label htmlFor="contrib-note">Note (optional)</label>
                <input
                  id="contrib-note"
                  type="text"
                  placeholder="e.g. December savings transfer"
                  value={contribNote}
                  onChange={(e) => setContribNote(e.target.value)}
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="btn-secondary" onClick={() => setContribGoal(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={isSaving}>
                  {isSaving ? 'Recording…' : 'Save Deposit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Savings Goal?"
        message={`Delete "${deleteTarget?.name}" and its ${deleteTarget?.contributions?.length || 0} recorded deposits?`}
        confirmText="Delete Goal"
        isDanger={true}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </section>
  );
}

export default SavingsGoalsManager;
