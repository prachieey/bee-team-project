// src/components/admin/AdminCharts.jsx
// Interactive SVG & CSS charts powered strictly by real MongoDB aggregations

import { useState } from 'react';
import { formatCurrency } from '../../utils/formatters';
import './AdminCharts.css';

/**
 * TrendBarChart – Monthly vertical bar chart for User Registrations, Group Creations, or Expense Counts
 */
export function TrendBarChart({
  data = [],
  valueKey = 'count',
  secondaryKey = null,
  primaryLabel = 'Count',
  secondaryLabel = 'Secondary',
  color = 'var(--lime)',
  secondaryColor = 'var(--lilac)',
  formatValue = (v) => v,
  emptyMessage = 'No records in this time window yet.',
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const values = data.map((d) => Math.max(Number(d[valueKey]) || 0, secondaryKey ? Number(d[secondaryKey]) || 0 : 0));
  const maxVal = Math.max(...values, 0);
  const hasData = values.some((v) => v > 0);

  if (!hasData) {
    return (
      <div className="admin-chart-empty">
        <p>{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="admin-bar-chart">
      <div className="admin-bar-chart-grid">
        <div className="admin-bar-grid-line" />
        <div className="admin-bar-grid-line" />
        <div className="admin-bar-grid-line" />
      </div>

      <div className="admin-bar-cols">
        {data.map((d, idx) => {
          const val1 = Number(d[valueKey]) || 0;
          const val2 = secondaryKey ? Number(d[secondaryKey]) || 0 : 0;
          const h1 = maxVal > 0 ? Math.round((val1 / maxVal) * 100) : 0;
          const h2 = maxVal > 0 ? Math.round((val2 / maxVal) * 100) : 0;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={d.key || d.label || idx}
              className={`admin-bar-col ${isHovered ? 'hovered' : ''}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {isHovered && (
                <div className="admin-chart-tooltip">
                  <div className="tooltip-title">{d.label}</div>
                  <div className="tooltip-line">
                    <span>{primaryLabel}:</span>
                    <strong>{formatValue(val1)}</strong>
                  </div>
                  {secondaryKey && (
                    <div className="tooltip-line">
                      <span>{secondaryLabel}:</span>
                      <strong>{formatValue(val2)}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="admin-bar-pair">
                <div
                  className="admin-bar-fill"
                  style={{
                    height: `${val1 > 0 ? Math.max(8, h1) : 0}%`,
                    background: color,
                  }}
                />
                {secondaryKey && (
                  <div
                    className="admin-bar-fill"
                    style={{
                      height: `${val2 > 0 ? Math.max(8, h2) : 0}%`,
                      background: secondaryColor,
                    }}
                  />
                )}
              </div>
              <span className="admin-bar-label">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * ExpenseAreaLineChart – Interactive SVG smooth area + line chart for Expense Activity over time
 */
export function ExpenseAreaLineChart({ data = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const amounts = data.map((d) => Number(d.groupAmount || 0) + Number(d.personalAmount || 0));
  const maxVal = Math.max(...amounts, 0);
  const hasData = amounts.some((v) => v > 0);

  if (!hasData || data.length === 0) {
    return (
      <div className="admin-chart-empty">
        <p>No expense activity recorded in this window yet.</p>
      </div>
    );
  }

  const width = 560;
  const height = 210;
  const padX = 24;
  const padTop = 20;
  const padBottom = 32;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const points = data.map((d, i) => {
    const x = data.length === 1 ? padX + plotW / 2 : padX + (i / (data.length - 1)) * plotW;
    const total = Number(d.groupAmount || 0) + Number(d.personalAmount || 0);
    const y = padTop + plotH - (maxVal > 0 ? (total / maxVal) * plotH : 0);
    return { x, y, total, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  return (
    <div className="admin-svg-chart-wrap">
      {hoveredIdx !== null && points[hoveredIdx] && (
        <div className="admin-svg-floating-stat">
          <strong>{points[hoveredIdx].label}</strong>
          <span>Group: {formatCurrency(points[hoveredIdx].groupAmount || 0)}</span>
          <span>Personal: {formatCurrency(points[hoveredIdx].personalAmount || 0)}</span>
          <span>Total: {formatCurrency(points[hoveredIdx].total)}</span>
        </div>
      )}

      <svg viewBox={`0 0 ${width} ${height}`} className="admin-svg-chart" role="img" aria-label="Expense activity over time">
        <defs>
          <linearGradient id="expenseAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1F6B4F" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#1F6B4F" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {[0, 0.5, 1].map((t) => {
          const gy = padTop + plotH * t;
          return (
            <line
              key={t}
              x1={padX}
              y1={gy}
              x2={width - padX}
              y2={gy}
              stroke="#E3DDD0"
              strokeDasharray="4 4"
            />
          );
        })}

        {/* Area & Line */}
        <path d={areaPath} fill="url(#expenseAreaGrad)" />
        <path d={linePath} fill="none" stroke="#1F6B4F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />

        {/* Points & Labels */}
        {points.map((p, idx) => (
          <g
            key={p.key || idx}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            style={{ cursor: 'pointer' }}
          >
            <circle
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === idx ? 7 : 5}
              fill={hoveredIdx === idx ? '#d7f26b' : '#1F6B4F'}
              stroke="#1B1A17"
              strokeWidth="2"
            />
            <text
              x={p.x}
              y={height - 8}
              textAnchor="middle"
              fontSize="11"
              fill="#5E5A52"
              fontWeight="600"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * DonutDistributionChart – Interactive SVG donut chart for Settlement Status or Split Distribution
 */
export function DonutDistributionChart({ segments = [], centerLabel = 'Total', centerValue = '0' }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);

  if (total === 0) {
    return (
      <div className="admin-chart-empty">
        <p>No settlement records available yet.</p>
      </div>
    );
  }

  const size = 176;
  const strokeWidth = 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const computedSegments = segments.reduce((acc, seg) => {
    const val = Number(seg.value) || 0;
    const prevOffset = acc.length > 0 ? acc[acc.length - 1].nextOffset : 0;
    const frac = val > 0 ? val / total : 0;
    acc.push({
      ...seg,
      val,
      frac,
      dashLength: frac * circumference,
      dashOffset: -prevOffset * circumference,
      nextOffset: prevOffset + frac,
    });
    return acc;
  }, []);

  return (
    <div className="admin-donut-wrap">
      <div className="admin-donut-svg-box">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--surface-2)"
            strokeWidth={strokeWidth}
          />
          {computedSegments.map((seg, idx) => {
            if (seg.val <= 0) return null;

            return (
              <circle
                key={seg.label}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={hoveredIdx === idx ? strokeWidth + 4 : strokeWidth}
                strokeDasharray={`${seg.dashLength} ${circumference}`}
                strokeDashoffset={seg.dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ transition: 'stroke-width 150ms ease', cursor: 'pointer' }}
              />
            );
          })}
        </svg>
        <div className="admin-donut-center">
          <span className="admin-donut-center-val">{centerValue}</span>
          <span className="admin-donut-center-lbl">{centerLabel}</span>
        </div>
      </div>

      <div className="admin-donut-legend">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round(((Number(seg.value) || 0) / total) * 100) : 0;
          return (
            <div
              key={seg.label}
              className={`admin-donut-legend-row ${hoveredIdx === idx ? 'active' : ''}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="admin-donut-legend-left">
                <span className="admin-legend-swatch" style={{ background: seg.color }} />
                <span>{seg.label}</span>
              </div>
              <div className="admin-donut-legend-right">
                <strong>{seg.displayValue ?? seg.value}</strong>
                <span className="text-muted">({pct}%)</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
