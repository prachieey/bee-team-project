// src/components/insights/SuggestionsPanel.jsx
// Data-driven Personalized Financial Recommendations rendered from real backend analytics

import {
  Sparkles,
  AlertTriangle,
  TrendingUp,
  Lightbulb,
  Repeat,
  CheckCircle2,
} from 'lucide-react';

const SEVERITY_META = {
  high: { label: 'Action Needed', icon: AlertTriangle },
  medium: { label: 'Heads Up', icon: TrendingUp },
  info: { label: 'Opportunity', icon: Lightbulb },
  positive: { label: 'On Track', icon: CheckCircle2 },
};

function SuggestionsPanel({ suggestions = [], monthLabel }) {
  return (
    <section className="section-card insights-section" aria-label="Personalized Financial Suggestions">
      <div className="insights-section-header">
        <div>
          <h2 className="insights-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={19} color="var(--green-deep)" />
            <span>Personalized Financial Suggestions</span>
          </h2>
          <p className="insights-section-sub">
            Explainable insights derived directly from your {monthLabel} expenses, budgets, and goals.
          </p>
        </div>

        <span className="insights-engine-badge">SettleUp Insights Engine</span>
      </div>

      {suggestions.length === 0 ? (
        <div className="insights-empty-inline">
          <Sparkles size={26} />
          <h4>No recommendations triggered for {monthLabel}</h4>
          <p>
            As you record expenses, set monthly budgets, or add savings goals, SettleUp will surface
            tailored spending alerts and savings tips here.
          </p>
        </div>
      ) : (
        <div className="insights-suggestions-grid">
          {suggestions.map((item) => {
            const meta = SEVERITY_META[item.severity] || SEVERITY_META.info;
            const IconComponent = item.type === 'recurring_pattern' ? Repeat : meta.icon;

            return (
              <article key={item.id} className={`insights-suggestion-card sev-${item.severity}`}>
                <div className="insights-suggestion-top">
                  <span className={`insights-sev-pill sev-${item.severity}`}>
                    <IconComponent size={13} />
                    <span>{meta.label}</span>
                  </span>
                  <span className="insights-cat-chip">{item.category}</span>
                </div>

                <h3 className="insights-suggestion-title">{item.title}</h3>
                <p className="insights-suggestion-msg">{item.message}</p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default SuggestionsPanel;
