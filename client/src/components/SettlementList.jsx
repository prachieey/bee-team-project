// src/components/SettlementList.jsx
// Displays net balances and greedy settlement repayment instructions
import { useState } from 'react';
import { formatCurrency, formatDate } from '../utils/formatters';
import {
  ArrowRight,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
  Scale,
  Check,
  RotateCcw,
  History,
} from 'lucide-react';
import { markPayment, reversePayment } from '../services/groupService';
import './SettlementList.css';

function SettlementList({
  netBalances = {},
  transactions = [],
  paymentHistory = [],
  memberMap = {},
  onToast,
  groupId,
  onRefresh,
}) {
  const [settledTxnIds, setSettledTxnIds] = useState(new Set());
  const [pendingIds, setPendingIds] = useState(new Set());
  const [partialAmounts, setPartialAmounts] = useState({});
  const [reversingId, setReversingId] = useState(null);
  const balanceEntries = Object.entries(netBalances);

  const getMemberName = (id) => {
    return memberMap[id]?.name || memberMap[id]?.email || id;
  };

  const getInitials = (name) => {
    if (!name) return 'M';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  // Calls backend to record full or partial payment and refresh data
  const handleMarkPaid = async (index, fromId, toId, fromName, toName, defaultAmount) => {
    const customVal = partialAmounts[index];
    const payAmount =
      customVal !== undefined && customVal !== '' ? Number(customVal) : Number(defaultAmount);

    if (isNaN(payAmount) || payAmount <= 0) {
      onToast?.('Please enter a valid payment amount greater than ₹0.', 'error');
      return;
    }

    setPendingIds((prev) => new Set(prev).add(index));
    try {
      await markPayment(groupId, { from: fromId, to: toId, amount: payAmount });
      setPartialAmounts((prev) => {
        const next = { ...prev };
        delete next[index];
        return next;
      });
      onRefresh?.();
      onToast?.(
        `Payment of ${formatCurrency(payAmount)} from ${fromName} to ${toName} recorded.`,
        'success'
      );
    } catch (err) {
      console.error('Error marking payment:', err);
      onToast?.(err.response?.data?.message || 'Failed to record payment. Please try again.', 'error');
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  };

  // Calls backend to reverse a recorded settlement payment
  const handleReversePayment = async (payment) => {
    setReversingId(payment._id);
    try {
      await reversePayment(groupId, payment._id);
      onRefresh?.();
      onToast?.(
        `Reversed settlement of ${formatCurrency(payment.amount)} (${payment.fromName} → ${payment.toName}).`,
        'info'
      );
    } catch (err) {
      console.error('Error reversing payment:', err);
      onToast?.(err.response?.data?.message || 'Failed to reverse settlement.', 'error');
    } finally {
      setReversingId(null);
    }
  };

  const isAllSettled =
    transactions.length === 0 &&
    balanceEntries.every(([, bal]) => Math.abs(bal) < 0.01);

  return (
    <div className="settlement-container">
      {/* 1. Net Balances Section */}
      <section className="settlement-section" aria-label="Group net balances">
        <div className="section-header-row">
          <div>
            <h3 className="section-title">Who’s up, who’s down</h3>
            <p className="section-desc">
              A quick snapshot of where everyone stands.
            </p>
          </div>
          <div className="section-badge-pill">
            <Scale size={14} />
            <span>At a glance</span>
          </div>
        </div>

        {balanceEntries.length === 0 ? (
          <p className="text-muted">No expenses recorded for this group yet.</p>
        ) : (
          <div className="balances-grid">
            {balanceEntries.map(([userId, balance]) => {
              const roundedBal = Math.round(balance * 100) / 100;
              const isPositive = roundedBal > 0.005;
              const isNegative = roundedBal < -0.005;
              const isZero = !isPositive && !isNegative;
              const name = getMemberName(userId);

              return (
                <div
                  key={userId}
                  className={`balance-card ${
                    isPositive ? 'positive' : isNegative ? 'negative' : 'settled'
                  }`}
                >
                  <div className="balance-card-header">
                    <div className="avatar-circle sm">
                      {getInitials(name)}
                    </div>
                    <span className="balance-member-name" title={name}>{name}</span>
                  </div>

                  <div className="balance-amount">
                    {isPositive && `+ ${formatCurrency(roundedBal)}`}
                    {isNegative && `- ${formatCurrency(Math.abs(roundedBal))}`}
                    {isZero && formatCurrency(0)}
                  </div>

                  <div className="balance-status-row">
                    {isPositive && (
                      <span className="balance-badge positive">
                        <ArrowDownLeft size={13} />
                        <span>Gets back</span>
                      </span>
                    )}
                    {isNegative && (
                      <span className="balance-badge negative">
                        <ArrowUpRight size={13} />
                        <span>Owes group</span>
                      </span>
                    )}
                    {isZero && (
                      <span className="balance-badge settled">
                        <Check size={13} />
                        <span>Settled up</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Repayment Plan (Who Pays Whom) */}
      <section className="settlement-section" aria-label="Optimal repayment plan">
        <div className="section-header-row">
          <div>
            <h3 className="section-title">The easiest way to settle</h3>
            <p className="section-desc">
              Fewer payments, less fuss, everyone square.
            </p>
          </div>
          <div className="section-badge-pill">
            <Sparkles size={14} />
            <span>Nice and simple</span>
          </div>
        </div>

        {isAllSettled ? (
          <div className="all-settled-box">
            <div className="settled-icon-circle">
              <CheckCircle2 size={36} color="var(--income-green)" />
            </div>
              <h4>You&apos;re all settled up!</h4>
              <p>No pending repayments in this group — everyone&apos;s balances are square.</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="all-settled-box">
            <div className="settled-icon-circle">
              <CheckCircle2 size={36} color="var(--income-green)" />
            </div>
            <h4>No Transactions Needed</h4>
            <p>All members currently have balanced shares.</p>
          </div>
        ) : (
          <div className="transactions-list">
            {transactions.map((txn, index) => {
              const fromName = txn.fromName || getMemberName(txn.from);
              const toName   = txn.toName   || getMemberName(txn.to);
              const isMarked = settledTxnIds.has(index);
              const isPending = pendingIds.has(index);

              return (
                <div key={index} className={`repayment-card ${isMarked ? 'is-settled' : ''}`}>
                  {/* Debtor */}
                  <div className="repayment-party debtor">
                    <span className="party-role">Pays</span>
                    <div className="party-info">
                      <div className="avatar-circle sm">
                        {getInitials(fromName)}
                      </div>
                      <strong>{fromName}</strong>
                    </div>
                  </div>

                  {/* Transfer Flow & Amount */}
                  <div className="repayment-center">
                    <span className="repayment-amount-pill">
                      {formatCurrency(txn.amount)}
                    </span>
                    <div className="repayment-flow-arrow">
                      <span className="flow-line" />
                      <ArrowRight size={18} className="arrow-head" />
                    </div>
                  </div>

                  {/* Creditor */}
                  <div className="repayment-party creditor">
                    <span className="party-role">Receives</span>
                    <div className="party-info">
                      <div className="avatar-circle sm">
                        {getInitials(toName)}
                      </div>
                      <strong>{toName}</strong>
                    </div>
                  </div>

                  {/* Action (supports partial or full payment) */}
                  <div className="repayment-action" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={txn.amount}
                      placeholder={String(txn.amount)}
                      value={partialAmounts[index] ?? ''}
                      onChange={(e) =>
                        setPartialAmounts((prev) => ({ ...prev, [index]: e.target.value }))
                      }
                      aria-label={`Payment amount from ${fromName} to ${toName}`}
                      title="Leave blank for full amount, or enter partial reimbursement"
                      style={{
                        width: '92px',
                        padding: '0.35rem 0.5rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border-color, #d1d5db)',
                        fontSize: '0.82rem',
                      }}
                    />
                    <button
                      className={`btn-sm ${isMarked ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => handleMarkPaid(index, txn.from, txn.to, fromName, toName, txn.amount)}
                      disabled={isMarked || isPending}
                    >
                      {isMarked ? (
                        <>
                          <Check size={14} />
                          <span>Acknowledged</span>
                        </>
                      ) : isPending ? (
                        <span>Processing…</span>
                      ) : (
                        <span>Mark Paid</span>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Recorded Settlement History (with Reversal support) */}
      {paymentHistory.length > 0 && (
        <section className="settlement-section" aria-label="Settlement payment history">
          <div className="section-header-row">
            <div>
              <h3 className="section-title">Recorded Settlements</h3>
              <p className="section-desc">
                Reimbursements already credited to wallets. Reverse if recorded by mistake.
              </p>
            </div>
            <div className="section-badge-pill">
              <History size={14} />
              <span>{paymentHistory.length} recorded</span>
            </div>
          </div>

          <div className="transactions-list">
            {paymentHistory.map((p) => (
              <div key={p._id} className="repayment-card is-settled">
                <div className="repayment-party debtor">
                  <span className="party-role">Paid by</span>
                  <div className="party-info">
                    <div className="avatar-circle sm">{getInitials(p.fromName)}</div>
                    <strong>{p.fromName}</strong>
                  </div>
                </div>

                <div className="repayment-center">
                  <span className="repayment-amount-pill">{formatCurrency(p.amount)}</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                    {formatDate(p.paidAt)}
                  </span>
                </div>

                <div className="repayment-party creditor">
                  <span className="party-role">Reimbursed</span>
                  <div className="party-info">
                    <div className="avatar-circle sm">{getInitials(p.toName)}</div>
                    <strong>{p.toName}</strong>
                  </div>
                </div>

                <div className="repayment-action">
                  <button
                    className="btn-danger btn-sm"
                    onClick={() => handleReversePayment(p)}
                    disabled={reversingId === p._id}
                    title="Reverse this settlement payment"
                  >
                    <RotateCcw size={13} />
                    <span>{reversingId === p._id ? 'Reversing…' : 'Reverse'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default SettlementList;
