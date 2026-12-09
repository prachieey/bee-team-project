// src/test/FinancialInsights.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import FinancialInsights from '../pages/FinancialInsights';
import {
  getInsightsSummary,
  getInsightsCategories,
  getInsightsTrends,
  getInsightsSuggestions,
  getBudgets,
  getSavingsGoals,
} from '../services/financialInsightsService';

// Mock the Financial Insights API service (no real backend or MongoDB calls)
vi.mock('../services/financialInsightsService', () => ({
  getInsightsSummary: vi.fn(),
  getInsightsCategories: vi.fn(),
  getInsightsTrends: vi.fn(),
  getInsightsSuggestions: vi.fn(),
  getBudgets: vi.fn(),
  createBudget: vi.fn(),
  updateBudget: vi.fn(),
  deleteBudget: vi.fn(),
  getSavingsGoals: vi.fn(),
  createSavingsGoal: vi.fn(),
  updateSavingsGoal: vi.fn(),
  addGoalContribution: vi.fn(),
  deleteSavingsGoal: vi.fn(),
}));

// Mock focused child sections while keeping SuggestionsPanel real to verify suggestion rendering
vi.mock('../components/insights/InsightsCharts', () => ({
  MonthlyTrendChart: ({ trends }) => (
    <div data-testid="mock-monthly-trend-chart">Trend months: {trends.length}</div>
  ),
  CategoryBreakdownPanel: ({ categories }) => (
    <div data-testid="mock-category-breakdown">Categories: {categories.length}</div>
  ),
}));

vi.mock('../components/insights/BudgetManager', () => ({
  default: ({ monthLabel, budgets }) => (
    <section aria-label="Monthly Budgets">
      <h2>Monthly Budgets ({monthLabel})</h2>
      <div data-testid="mock-budgets-count">Budgets: {budgets.length}</div>
    </section>
  ),
}));

vi.mock('../components/insights/SavingsGoalsManager', () => ({
  default: ({ goals }) => (
    <section aria-label="Savings Goals">
      <h2>Savings Goals</h2>
      <div data-testid="mock-goals-count">Goals: {goals.length}</div>
    </section>
  ),
}));

function buildSummaryResponse(overrides = {}) {
  return {
    data: {
      success: true,
      data: {
        month: '2026-12',
        label: 'Dec 2026',
        summary: {
          month: '2026-12',
          label: 'Dec 2026',
          personalSpending: 4500,
          personalCount: 4,
          personalIncome: 50000,
          groupShareSpending: 2250,
          groupShareCount: 2,
          groupPaidOutOfPocket: 5000,
          combinedSpending: 6750,
          previousMonth: '2026-11',
          previousMonthLabel: 'Nov 2026',
          previousMonthSpending: 5400,
          spendingDelta: 1350,
          percentageChange: 25,
          highestCategory: {
            category: 'Food',
            personalAmount: 2000,
            groupShareAmount: 1000,
            totalAmount: 3000,
            count: 3,
            percentage: 44.4,
          },
          ...overrides,
        },
        highestCategory:
          overrides.highestCategory !== undefined
            ? overrides.highestCategory
            : {
                category: 'Food',
                totalAmount: 3000,
                percentage: 44.4,
              },
      },
    },
  };
}

function setupDefaultMocks({
  summaryOverrides = {},
  categories = [
    {
      category: 'Food',
      personalAmount: 2000,
      groupShareAmount: 1000,
      totalAmount: 3000,
      count: 3,
      percentage: 44.4,
    },
  ],
  trends = [
    {
      month: '2026-12',
      label: 'Dec 2026',
      shortLabel: 'Dec 26',
      personalSpending: 4500,
      groupShareSpending: 2250,
      combinedSpending: 6750,
    },
  ],
  suggestions = [],
  budgets = [],
  goals = [],
} = {}) {
  getInsightsSummary.mockResolvedValue(buildSummaryResponse(summaryOverrides));
  getInsightsCategories.mockResolvedValue({
    data: {
      success: true,
      data: {
        month: '2026-12',
        label: 'Dec 2026',
        combinedSpending: summaryOverrides.combinedSpending ?? 6750,
        categories,
      },
    },
  });
  getInsightsTrends.mockResolvedValue({
    data: {
      success: true,
      data: {
        month: '2026-12',
        trends,
      },
    },
  });
  getInsightsSuggestions.mockResolvedValue({
    data: {
      success: true,
      data: {
        month: '2026-12',
        label: 'Dec 2026',
        suggestions,
      },
    },
  });
  getBudgets.mockResolvedValue({
    data: {
      success: true,
      month: '2026-12',
      count: budgets.length,
      data: budgets,
    },
  });
  getSavingsGoals.mockResolvedValue({
    data: {
      success: true,
      count: goals.length,
      data: goals,
    },
  });
}

function renderInsightsPage(props = {}) {
  return render(
    <MemoryRouter>
      <FinancialInsights {...props} />
    </MemoryRouter>
  );
}

describe('FinancialInsights Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Test 1: renders the Financial Insights heading and dashboard sections after loading', async () => {
    setupDefaultMocks({
      budgets: [{ _id: 'b1', category: 'Food', limitAmount: 4000 }],
      goals: [{ _id: 'g1', name: 'Emergency Fund', targetAmount: 50000 }],
    });

    renderInsightsPage({ onToast: vi.fn() });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: /financial insights/i })
      ).toBeInTheDocument();
    });

    expect(screen.getByLabelText('Monthly expense overview')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /monthly expense trend/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /category breakdown/i })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /personalized financial suggestions/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /monthly budgets/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /savings goals/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Select month')).toBeInTheDocument();
  });

  it('Test 2: displays combined monthly spending, personal spending, and allocated group share', async () => {
    setupDefaultMocks({
      summaryOverrides: {
        combinedSpending: 6750,
        personalSpending: 4500,
        personalCount: 4,
        groupShareSpending: 2250,
        groupShareCount: 2,
        groupPaidOutOfPocket: 5000,
        previousMonthSpending: 5400,
        previousMonthLabel: 'Nov 2026',
        percentageChange: 25,
      },
    });

    renderInsightsPage({ onToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByText('Combined Monthly Spending')).toBeInTheDocument();
    });

    expect(screen.getByText('₹6,750.00')).toBeInTheDocument();
    expect(screen.getByText('Personal Spending')).toBeInTheDocument();
    expect(screen.getByText('₹4,500.00')).toBeInTheDocument();
    expect(screen.getByText('Allocated Group Share')).toBeInTheDocument();
    expect(screen.getByText('₹2,250.00')).toBeInTheDocument();
    expect(screen.getByText(/Paid out of pocket: ₹5,000\.00/i)).toBeInTheDocument();
  });

  it('Test 3: passes AI-generated suggestions to SuggestionsPanel and displays them', async () => {
    const sampleSuggestions = [
      {
        id: 'mom-spike-Food',
        type: 'month_over_month_increase',
        severity: 'medium',
        category: 'Food',
        title: 'Food spending increased',
        message: 'You spent ₹3,000 on Food this month, which is 25% more than last month.',
        source: 'rule-engine',
      },
      {
        id: 'budget-exceeded-Shopping',
        type: 'budget_exceeded',
        severity: 'high',
        category: 'Shopping',
        title: 'Shopping budget exceeded',
        message: 'Your Shopping expenses have exceeded your monthly budget by ₹500.',
        source: 'rule-engine',
      },
      {
        id: 'discretionary-goal-Entertainment',
        type: 'discretionary_reduction',
        severity: 'info',
        category: 'Entertainment',
        title: 'Redirect discretionary Entertainment spend',
        message:
          'Reducing your monthly Entertainment spending by ₹500 could help you reach your "New Laptop" target sooner.',
        source: 'rule-engine',
      },
    ];

    setupDefaultMocks({ suggestions: sampleSuggestions });

    renderInsightsPage({ onToast: vi.fn() });

    await waitFor(() => {
      expect(getInsightsSuggestions).toHaveBeenCalledTimes(1);
    });

    expect(screen.getByText('Food spending increased')).toBeInTheDocument();
    expect(
      screen.getByText(
        'You spent ₹3,000 on Food this month, which is 25% more than last month.'
      )
    ).toBeInTheDocument();

    expect(screen.getByText('Shopping budget exceeded')).toBeInTheDocument();
    expect(
      screen.getByText('Your Shopping expenses have exceeded your monthly budget by ₹500.')
    ).toBeInTheDocument();

    expect(screen.getByText('Redirect discretionary Entertainment spend')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Reducing your monthly Entertainment spending by ₹500 could help you reach your "New Laptop" target sooner.'
      )
    ).toBeInTheDocument();
  });

  it('Test 4: renders empty expense state and Log Expense / View Groups links when combinedSpending is zero', async () => {
    setupDefaultMocks({
      summaryOverrides: {
        combinedSpending: 0,
        personalSpending: 0,
        personalCount: 0,
        groupShareSpending: 0,
        groupShareCount: 0,
        groupPaidOutOfPocket: 0,
        previousMonthSpending: 0,
        percentageChange: 0,
        highestCategory: null,
      },
      categories: [],
      trends: [],
      suggestions: [],
    });

    renderInsightsPage({ onToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByText(/No expenses recorded for/i)).toBeInTheDocument();
    });

    const logExpenseLink = screen.getByRole('link', { name: /log expense/i });
    const viewGroupsLink = screen.getByRole('link', { name: /view groups/i });

    expect(logExpenseLink).toBeInTheDocument();
    expect(logExpenseLink).toHaveAttribute('href', '/transactions?action=expense');

    expect(viewGroupsLink).toBeInTheDocument();
    expect(viewGroupsLink).toHaveAttribute('href', '/groups');
  });

  it('Test 5: displays error message and calls error toast callback when API request fails', async () => {
    const onToast = vi.fn();
    const apiError = {
      response: {
        data: {
          message: 'Unable to load monthly financial insights.',
        },
      },
    };

    getInsightsSummary.mockRejectedValue(apiError);
    getInsightsCategories.mockRejectedValue(apiError);
    getInsightsTrends.mockRejectedValue(apiError);
    getInsightsSuggestions.mockRejectedValue(apiError);
    getBudgets.mockRejectedValue(apiError);
    getSavingsGoals.mockRejectedValue(apiError);

    renderInsightsPage({ onToast });

    await waitFor(() => {
      expect(
        screen.getByText('Unable to load monthly financial insights.')
      ).toBeInTheDocument();
    });

    expect(onToast).toHaveBeenCalledWith('Unable to load monthly financial insights.', 'error');
  });
});
