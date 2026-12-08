// services/recommendationEngine.js
// Explainable, deterministic financial recommendation engine driven by real user analytics.
// Modular design: external LLM/AI providers can be plugged in via an optional adapter without rewriting analytics.

const { DISCRETIONARY_CATEGORIES } = require('../utils/categories');

const formatINR = (amount) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);

/**
 * Rule-based explainable insights generator.
 * Every suggestion is computed directly from the user's real MongoDB analytics context.
 */
function generateRuleBasedSuggestions(context) {
  const suggestions = [];
  const { summary, categories, priorMonths, budgets, goals, seriesWithItems } = context;

  // 1. Budget Exceeded & Approaching-Limit Warnings
  budgets.forEach((b) => {
    const label = b.category === 'Overall' ? 'overall monthly' : b.category;
    if (b.status === 'exceeded') {
      suggestions.push({
        id: `budget-exceeded-${b.category}`,
        type: 'budget_exceeded',
        severity: 'high',
        category: b.category,
        title: `${b.category} budget exceeded`,
        message: `Your ${label} expenses have exceeded your monthly budget by ${formatINR(b.overspentAmount)} (${formatINR(b.spentAmount)} spent vs ${formatINR(b.limitAmount)} limit).`,
        metrics: {
          limitAmount: b.limitAmount,
          spentAmount: b.spentAmount,
          overspentAmount: b.overspentAmount,
          percentageUsed: b.percentageUsed,
        },
        source: 'rule-engine',
      });
    } else if (b.status === 'warning') {
      suggestions.push({
        id: `budget-warning-${b.category}`,
        type: 'budget_warning',
        severity: 'medium',
        category: b.category,
        title: `Approaching ${b.category} budget limit`,
        message: `You have used ${b.percentageUsed}% of your ${label} budget (${formatINR(b.spentAmount)} of ${formatINR(b.limitAmount)}), with ${formatINR(b.remainingAmount)} remaining.`,
        metrics: {
          limitAmount: b.limitAmount,
          spentAmount: b.spentAmount,
          remainingAmount: b.remainingAmount,
          percentageUsed: b.percentageUsed,
        },
        source: 'rule-engine',
      });
    }
  });

  // 2. Month-over-Month Category Increases
  categories.forEach((cat) => {
    if (
      cat.previousMonthAmount > 0 &&
      cat.percentageChange !== null &&
      cat.percentageChange >= 15 &&
      cat.deltaFromPrevious >= 100
    ) {
      suggestions.push({
        id: `mom-spike-${cat.category}`,
        type: 'month_over_month_increase',
        severity: cat.percentageChange >= 40 ? 'high' : 'medium',
        category: cat.category,
        title: `${cat.category} spending increased`,
        message: `You spent ${formatINR(cat.totalAmount)} on ${cat.category} this month, which is ${cat.percentageChange}% more than last month (${formatINR(cat.previousMonthAmount)}).`,
        metrics: {
          currentAmount: cat.totalAmount,
          previousAmount: cat.previousMonthAmount,
          percentageChange: cat.percentageChange,
        },
        source: 'rule-engine',
      });
    }
  });

  // 3. Unusually High Spending vs Multi-Month Personal Baseline
  const activePriorMonths = (priorMonths || []).filter((m) => m.combinedSpending > 0);
  if (activePriorMonths.length >= 2) {
    categories.forEach((cat) => {
      const priorVals = activePriorMonths
        .map((m) => m.categoryBreakdown.find((c) => c.category === cat.category)?.totalAmount || 0)
        .filter((v) => v > 0);

      if (priorVals.length >= 2) {
        const avg = priorVals.reduce((s, v) => s + v, 0) / priorVals.length;
        if (avg > 0 && cat.totalAmount > avg * 1.35 && cat.totalAmount - avg >= 200) {
          const pctAbove = Math.round(((cat.totalAmount - avg) / avg) * 100);
          suggestions.push({
            id: `baseline-anomaly-${cat.category}`,
            type: 'unusual_spending',
            severity: 'medium',
            category: cat.category,
            title: `Unusually high ${cat.category} spend`,
            message: `${cat.category} spending (${formatINR(cat.totalAmount)}) is ${pctAbove}% above your recent ${priorVals.length}-month average of ${formatINR(Math.round(avg))}.`,
            metrics: {
              currentAmount: cat.totalAmount,
              historicalAverage: Math.round(avg),
              percentageAboveAverage: pctAbove,
            },
            source: 'rule-engine',
          });
        }
      }
    });
  }

  // 4. Discretionary Reduction Opportunities tied to Spending or Active Savings Goals
  const activeIncompleteGoals = goals.filter((g) => !g.isCompleted && g.remainingAmount > 0);
  const discretionaryInMonth = categories.filter(
    (c) => DISCRETIONARY_CATEGORIES.includes(c.category) && c.totalAmount >= 300
  );

  if (discretionaryInMonth.length > 0 && summary.combinedSpending > 0) {
    const topDiscretionary = discretionaryInMonth[0];
    const suggestedCut = Math.max(
      100,
      Math.round((topDiscretionary.totalAmount * 0.15) / 50) * 50
    );

    if (activeIncompleteGoals.length > 0) {
      const topGoal = activeIncompleteGoals[0];
      suggestions.push({
        id: `discretionary-goal-${topDiscretionary.category}`,
        type: 'discretionary_reduction',
        severity: 'info',
        category: topDiscretionary.category,
        title: `Redirect discretionary ${topDiscretionary.category} spend`,
        message: `Reducing your monthly ${topDiscretionary.category} spending (${formatINR(topDiscretionary.totalAmount)}) by ${formatINR(suggestedCut)} could help you reach your "${topGoal.name}" target sooner.`,
        metrics: {
          category: topDiscretionary.category,
          currentAmount: topDiscretionary.totalAmount,
          suggestedMonthlyReduction: suggestedCut,
          goalName: topGoal.name,
        },
        source: 'rule-engine',
      });
    } else if (topDiscretionary.percentage >= 30) {
      suggestions.push({
        id: `discretionary-share-${topDiscretionary.category}`,
        type: 'discretionary_reduction',
        severity: 'info',
        category: topDiscretionary.category,
        title: `High discretionary share in ${topDiscretionary.category}`,
        message: `${topDiscretionary.category} represents ${topDiscretionary.percentage}% of your spending in ${summary.label}. Trimming it by ${formatINR(suggestedCut)} would save ${formatINR(suggestedCut * 12)} over a year.`,
        metrics: {
          currentAmount: topDiscretionary.totalAmount,
          sharePercent: topDiscretionary.percentage,
          suggestedMonthlyReduction: suggestedCut,
        },
        source: 'rule-engine',
      });
    }
  }

  // 5. Recurring Spending Pattern Detection (same normalized title across >= 2 months)
  const titleMonthMap = new Map();
  (seriesWithItems || []).forEach((m) => {
    m.items.forEach((item) => {
      const cleanTitle = (item.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (!cleanTitle || cleanTitle.length < 3) return;
      if (!titleMonthMap.has(cleanTitle)) {
        titleMonthMap.set(cleanTitle, {
          displayTitle: item.title,
          category: item.category,
          months: new Set(),
          amounts: [],
        });
      }
      const entry = titleMonthMap.get(cleanTitle);
      entry.months.add(m.month);
      entry.amounts.push(item.amount);
    });
  });

  const recurringPatterns = Array.from(titleMonthMap.values())
    .filter((entry) => entry.months.size >= 2)
    .sort((a, b) => b.months.size - a.months.size)
    .slice(0, 2);

  recurringPatterns.forEach((pat) => {
    const avgAmt = Math.round(
      pat.amounts.reduce((s, a) => s + a, 0) / pat.amounts.length
    );
    suggestions.push({
      id: `recurring-${pat.displayTitle.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      type: 'recurring_pattern',
      severity: 'info',
      category: pat.category,
      title: `Recurring expense detected: ${pat.displayTitle}`,
      message: `"${pat.displayTitle}" (${pat.category}) appeared across ${pat.months.size} months averaging ${formatINR(avgAmt)}. Consider budgeting for it regularly.`,
      metrics: {
        occurrences: pat.amounts.length,
        distinctMonths: pat.months.size,
        averageAmount: avgAmt,
      },
      source: 'rule-engine',
    });
  });

  // 6. Savings Goals Progress & Pace Check
  goals.forEach((goal) => {
    if (goal.isCompleted) {
      suggestions.push({
        id: `goal-complete-${goal._id}`,
        type: 'savings_goal_status',
        severity: 'positive',
        category: 'Savings',
        title: `Goal achieved: ${goal.name}`,
        message: `You have saved ${formatINR(goal.savedAmount)} and reached 100% of your "${goal.name}" target (${formatINR(goal.targetAmount)}).`,
        metrics: {
          targetAmount: goal.targetAmount,
          savedAmount: goal.savedAmount,
        },
        source: 'rule-engine',
      });
      return;
    }

    // Calculate contributions made in the selected month for pace check
    const contribInMonth = (goal.contributions || [])
      .filter((c) => {
        const d = new Date(c.date || c.createdAt);
        const mk = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        return mk === summary.month;
      })
      .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

    const onTrackThisMonth =
      goal.suggestedMonthlyContribution > 0 && contribInMonth >= goal.suggestedMonthlyContribution;

    const rateNote =
      goal.requiredIncomeSharePercent !== null
        ? ` That represents ${goal.requiredIncomeSharePercent}% of your ${goal.incomeSource === 'goal_input' ? 'specified' : 'logged'} monthly income (${formatINR(goal.incomeUsedForAnalysis)}).`
        : '';

    suggestions.push({
      id: `goal-pace-${goal._id}`,
      type: 'savings_goal_status',
      severity: goal.isPastDue ? 'high' : onTrackThisMonth ? 'positive' : 'medium',
      category: 'Savings',
      title: goal.isPastDue
        ? `Goal past target date: ${goal.name}`
        : onTrackThisMonth
          ? `On track for ${goal.name}`
          : `Savings pace for ${goal.name}`,
      message: goal.isPastDue
        ? `"${goal.name}" still needs ${formatINR(goal.remainingAmount)} and has passed its target date. Update the target date or add a contribution.`
        : onTrackThisMonth
          ? `You contributed ${formatINR(contribInMonth)} toward "${goal.name}" in ${summary.label}, meeting the ${formatINR(goal.suggestedMonthlyContribution)}/month pace needed for ${formatINR(goal.remainingAmount)} remaining.`
          : `To reach "${goal.name}" (${formatINR(goal.remainingAmount)} remaining), aim to save ${formatINR(goal.suggestedMonthlyContribution)}/month.${rateNote}`,
      metrics: {
        targetAmount: goal.targetAmount,
        savedAmount: goal.savedAmount,
        remainingAmount: goal.remainingAmount,
        suggestedMonthlyContribution: goal.suggestedMonthlyContribution,
        contributionsThisMonth: contribInMonth,
      },
      source: 'rule-engine',
    });
  });

  // Sort high -> medium -> info -> positive
  const priorityOrder = { high: 0, medium: 1, info: 2, positive: 3 };
  suggestions.sort((a, b) => (priorityOrder[a.severity] ?? 9) - (priorityOrder[b.severity] ?? 9));

  return suggestions;
}

/**
 * Modular entry point: allows plugging in an external AI/LLM adapter in the future
 * while keeping deterministic analytics calculations as the verified foundation.
 */
async function generateFinancialSuggestions(context, options = {}) {
  const ruleSuggestions = generateRuleBasedSuggestions(context);
  if (typeof options.aiEnhancer === 'function') {
    return await options.aiEnhancer(context, ruleSuggestions);
  }
  return ruleSuggestions;
}

module.exports = {
  generateFinancialSuggestions,
  generateRuleBasedSuggestions,
};
