// src/components/insights/InsightsCharts.jsx
// Interactive Monthly Spending Trend & Category Breakdown charts built from real SettleUp data

import { useState } from 'react';
import { formatCurrency } from '../../utils/formatters';
import { getCategoryIcon } from '../../utils/categoryIcons';
import { TrendingUp, TrendingDown } from 'lucide-react';

export function MonthlyTrendChart({ trends = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const maxCombined = Math.max(...trends.map((t) => Number(t.combinedSpending) || 0), 0);
  const hasData = maxCombined > 0;

  if (!hasData) {
    return (
      <div className="insights-chart-empty">
        <p>No monthly expense trend yet.</p>
        <span>Add personal expenses or group bills to visualize your 6-month trajectory.</span>
      </div>
    );
  }

  return (
    <div>
      <div className="insights-chart-legend">
        <span><i style={{ background: 'var(--green-deep)' }} /> Personal</span>
        <span><i style={{ background: 'var(--lilac)' }} /> Group Share</span>
      </div>

      <div className="insights-trend-bars">
        {trends.map((m, idx) => {
          const personal = Number(m.personalSpending) || 0;
          const groupShare = Number(m.groupShareSpending) || 0;
          const combined = Number(m.combinedSpending) || 0;
          const totalHeightPct = maxCombined > 0 ? Math.round((combined / maxCombined) * 100) : 0;
          const personalPctOfBar = combined > 0 ? Math.round((personal / combined) * 100) : 0;
          const groupPctOfBar = combined > 0 ? 100 - personalPctOfBar : 0;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={m.month}
              className={`insights-trend-col ${isHovered ? 'hovered' : ''}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {isHovered && (
                <div className="insights-tooltip">
                  <strong>{m.label}</strong>
                  <div>Personal: {formatCurrency(personal)}</div>
                  <div>Group Share: {formatCurrency(groupShare)}</div>
                  <div className="tooltip-total">Combined: {formatCurrency(combined)}</div>
                </div>
              )}

              <div className="insights-bar-track">
                <div
                  className="insights-bar-stack"
                  style={{ height: `${combined > 0 ? Math.max(8, totalHeightPct) : 0}%` }}
                >
                  {groupShare > 0 && (
                    <div
                      className="insights-seg-group"
                      style={{ height: `${groupPctOfBar}%` }}
                    />
                  )}
                  {personal > 0 && (
                    <div
                      className="insights-seg-personal"
                      style={{ height: `${personalPctOfBar}%` }}
                    />
                  )}
                </div>
              </div>

              <span className="insights-bar-label">{m.shortLabel}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function CategoryBreakdownPanel({ categories = [], combinedSpending = 0, selectedCategory, onSelectCategory }) {
  if (!categories.length) {
    return (
      <div className="insights-chart-empty">
        <p>No categorized expenses for this month.</p>
        <span>Your personal expenses and group expense shares will break down here.</span>
      </div>
    );
  }

  return (
    <div className="insights-cat-list">
      {categories.map((cat) => {
        const isSelected = selectedCategory === cat.category;
        const personalPct = cat.totalAmount > 0 ? Math.round((cat.personalAmount / cat.totalAmount) * 100) : 0;
        const groupPct = cat.totalAmount > 0 ? 100 - personalPct : 0;

        return (
          <button
            type="button"
            key={cat.category}
            className={`insights-cat-row ${isSelected ? 'selected' : ''}`}
            onClick={() => onSelectCategory?.(isSelected ? 'All' : cat.category)}
          >
            <div className="insights-cat-top">
              <div className="insights-cat-left">
                <span className="insights-cat-icon">{getCategoryIcon(cat.category, 15)}</span>
                <div>
                  <span className="insights-cat-name">{cat.category}</span>
                  <span className="insights-cat-sub">
                    Personal {formatCurrency(cat.personalAmount)} • Group {formatCurrency(cat.groupShareAmount)}
                  </span>
                </div>
              </div>

              <div className="insights-cat-right">
                <strong>{formatCurrency(cat.totalAmount)}</strong>
                <div className="insights-cat-meta">
                  <span>{combinedSpending > 0 ? `${cat.percentage}%` : '0%'}</span>
                  {cat.percentageChange !== null && cat.previousMonthAmount > 0 && (
                    <span className={`insights-delta ${cat.deltaFromPrevious > 0 ? 'up' : 'down'}`}>
                      {cat.deltaFromPrevious > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                      {cat.percentageChange > 0 ? '+' : ''}{cat.percentageChange}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="insights-cat-bar-track">
              <div
                className="insights-cat-bar-fill"
                style={{ width: `${Math.min(100, cat.percentage)}%` }}
              >
                {personalPct > 0 && (
                  <span className="fill-personal" style={{ width: `${personalPct}%` }} />
                )}
                {groupPct > 0 && (
                  <span className="fill-group" style={{ width: `${groupPct}%` }} />
                )}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
