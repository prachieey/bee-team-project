// src/test/Dashboard.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '../pages/Dashboard';
import { getDashboardSummary } from '../services/dashboardService';

// Mock the Dashboard API service (no real backend or MongoDB calls)
vi.mock('../services/dashboardService', () => ({
  getDashboardSummary: vi.fn(),
  updateOpeningBalance: vi.fn(),
}));

// Mock AuthContext so Dashboard renders as a logged-in user
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'user-prachi', name: 'Prachi Behal', email: 'pbehal311@gmail.com' },
  }),
}));

// Mock FinanceChart child component to keep tests focused on Dashboard logic
vi.mock('../components/FinanceChart', () => ({
  default: ({ monthlySummary }) => (
    <div data-testid="mock-finance-chart">Monthly entries: {monthlySummary.length}</div>
  ),
}));

function buildDashboardResponse(overrides = {}) {
  return {
    data: {
      success: true,
      data: {
        monthlyIncome: 200000,
        personalExpenses: 1000,
        groupExpenses: 15000,
        groupReimbursements: 7500,
        availableBalance: 191500,
        netGroupExpense: 7500,
        netSpending: 8500,
        segments: {
          monthlyIncome: {
            total: 200000,
            count: 1,
            items: [
              {
                _id: 'txn-inc-1',
                title: 'Initial wallet balance',
                category: 'Opening Balance',
                description: 'Initial wallet balance',
                amount: 200000,
                date: '2026-12-08T00:00:00.000Z',
                type: 'income',
                source: 'personal',
              },
            ],
          },
          personalExpenses: {
            total: 1000,
            count: 1,
            items: [
              {
                _id: 'txn-exp-1',
                title: 'grocery',
                category: 'Food',
                description: 'grocery',
                amount: 1000,
                date: '2026-12-08T00:00:00.000Z',
                type: 'expense',
                source: 'personal',
              },
            ],
          },
          groupExpenses: {
            total: 15000,
            count: 1,
            items: [
              {
                _id: 'group-ge-1',
                expenseId: 'ge-1',
                title: 'villa',
                groupName: 'manali',
                groupId: 'grp-1',
                category: 'Group Expenses',
                description: 'villa (manali)',
                amount: 15000,
                date: '2026-12-08T00:00:00.000Z',
                type: 'expense',
                source: 'group',
              },
            ],
          },
          groupReimbursements: {
            total: 7500,
            count: 1,
            items: [
              {
                _id: 'reimb-1',
                senderId: 'user-piyanshi',
                senderName: 'Piyanshi',
                groupId: 'grp-1',
                groupName: 'manali',
                amount: 7500,
                date: '2026-12-08T00:00:00.000Z',
                category: 'Group Reimbursement',
                description: 'Piyanshi returned money (manali)',
                source: 'reimbursement',
              },
            ],
          },
        },
        reimbursementHistory: [
          {
            _id: 'reimb-1',
            senderId: 'user-piyanshi',
            senderName: 'Piyanshi',
            groupId: 'grp-1',
            groupName: 'manali',
            amount: 7500,
            date: '2026-12-08T00:00:00.000Z',
            category: 'Group Reimbursement',
            description: 'Piyanshi returned money (manali)',
            source: 'reimbursement',
          },
        ],
        totals: {
          monthlyIncome: 200000,
          personalExpenses: 1000,
          groupExpenses: 15000,
          groupReimbursements: 7500,
          availableBalance: 191500,
          income: 200000,
          expense: 16000,
          balance: 191500,
        },
        categoryBreakdown: [
          { _id: 'Group Expenses', category: 'Group Expenses', total: 15000, count: 1 },
          { _id: 'Food', category: 'Food', total: 1000, count: 1 },
        ],
        monthlySummary: [
          { _id: { month: 12, type: 'income' }, total: 200000 },
          { _id: { month: 12, type: 'expense' }, total: 16000 },
        ],
        recentTransactions: [
          {
            _id: 'txn-exp-1',
            type: 'expense',
            amount: 1000,
            category: 'Food',
            description: 'grocery',
            date: '2026-12-08T00:00:00.000Z',
            source: 'personal',
          },
        ],
        ...overrides,
      },
    },
  };
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>
  );
}

describe('Dashboard Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // TEST 1: Core 4-segment financial overview & Available Balance rendering
  it('renders all four financial segments and the Available Balance accurately', async () => {
    getDashboardSummary.mockResolvedValueOnce(buildDashboardResponse());

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Your money overview')).toBeInTheDocument();
    });

    // Personalized greeting uses first name from AuthContext
    expect(screen.getByText(/Prachi/i)).toBeInTheDocument();

    // Scope assertions to the "Your money overview" section
    const overview = screen.getByRole('region', { name: /Your money overview/i });

    // Four distinct segment headings
    expect(within(overview).getByText('Monthly Income')).toBeInTheDocument();
    expect(within(overview).getByText('Personal Expenses')).toBeInTheDocument();
    expect(within(overview).getByText('Group Expenses')).toBeInTheDocument();
    expect(within(overview).getByText('Reimbursements')).toBeInTheDocument();

    // Exact formatted INR values
    expect(within(overview).getByText('₹2,00,000.00')).toBeInTheDocument();
    expect(within(overview).getByText('₹1,000.00')).toBeInTheDocument();
    expect(within(overview).getByText('₹15,000.00')).toBeInTheDocument();
    expect(within(overview).getByText('₹7,500.00')).toBeInTheDocument();

    // Highlighted Available Balance card (2,00,000 - 1,000 - 15,000 + 7,500 = 1,91,500)
    expect(within(overview).getByText('AVAILABLE BALANCE')).toBeInTheDocument();
    expect(within(overview).getByText('₹1,91,500.00')).toBeInTheDocument();
  });

  // TEST 2: Interactive clickable segment detail drawer
  it('opens and closes the detailed history panel when a financial segment card is clicked', async () => {
    getDashboardSummary.mockResolvedValueOnce(buildDashboardResponse());

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Your money overview')).toBeInTheDocument();
    });

    // History drawer is hidden initially
    expect(screen.queryByText('Group Expenses History')).not.toBeInTheDocument();

    // Click the Group Expenses card
    const groupCard = screen.getByRole('button', { name: /Group Expenses/i });
    fireEvent.click(groupCard);

    // Drawer opens and displays the group expense record
    expect(screen.getByText('Group Expenses History')).toBeInTheDocument();
    expect(screen.getByText('villa')).toBeInTheDocument();

    // Click close button to dismiss drawer
    fireEvent.click(screen.getByRole('button', { name: /Close segment details/i }));
    expect(screen.queryByText('Group Expenses History')).not.toBeInTheDocument();
  });

  // TEST 3: Dedicated Group Reimbursements section kept separate from Monthly Income
  it('displays group reimbursements separately with sender name, group name, and Repayment badge', async () => {
    getDashboardSummary.mockResolvedValueOnce(buildDashboardResponse());

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Group Reimbursements')).toBeInTheDocument();
    });

    // Sender, group name, Repayment badge, and total pill appear in reimbursement section
    expect(screen.getByText('Piyanshi')).toBeInTheDocument();
    expect(screen.getByText('manali')).toBeInTheDocument();
    expect(screen.getByText('Repayment')).toBeInTheDocument();
    expect(screen.getByText(/Total Reimbursed:\s*₹7,500\.00/)).toBeInTheDocument();

    // Monthly Income must NOT include the ₹7,500 reimbursement (never ₹2,07,500)
    expect(screen.queryByText('₹2,07,500.00')).not.toBeInTheDocument();
  });

  // TEST 4: Empty state handling for a new user with zero transactions
  it('renders graceful empty states and Break Even status when the user has no financial data', async () => {
    getDashboardSummary.mockResolvedValueOnce(
      buildDashboardResponse({
        monthlyIncome: 0,
        personalExpenses: 0,
        groupExpenses: 0,
        groupReimbursements: 0,
        availableBalance: 0,
        segments: {
          monthlyIncome: { total: 0, count: 0, items: [] },
          personalExpenses: { total: 0, count: 0, items: [] },
          groupExpenses: { total: 0, count: 0, items: [] },
          groupReimbursements: { total: 0, count: 0, items: [] },
        },
        reimbursementHistory: [],
        categoryBreakdown: [],
        monthlySummary: [],
        recentTransactions: [],
      })
    );

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Break Even (₹0)')).toBeInTheDocument();
    });

    expect(screen.getByText('No group reimbursements received yet.')).toBeInTheDocument();
    expect(screen.getByText('No expense categories recorded yet.')).toBeInTheDocument();
    expect(screen.getByText('No recent activity.')).toBeInTheDocument();
  });

  // TEST 5: API error handling and Retry button recovery
  it('shows an error alert on API failure and recovers when the user clicks Retry', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    getDashboardSummary
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce(buildDashboardResponse());

    renderDashboard();

    await waitFor(() => {
      expect(
        screen.getByText(/Could not load financial summary/i)
      ).toBeInTheDocument();
    });

    // Click Retry and confirm dashboard recovers cleanly
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText('₹1,91,500.00')).toBeInTheDocument();
    });

    expect(getDashboardSummary).toHaveBeenCalledTimes(2);
    consoleSpy.mockRestore();
  });

  // TEST 6: Real-time balance refresh when settleup:balance-updated event fires
  it('refreshes the Available Balance in real time when settleup:balance-updated is dispatched', async () => {
    getDashboardSummary
      .mockResolvedValueOnce(buildDashboardResponse())
      .mockResolvedValueOnce(
        buildDashboardResponse({
          personalExpenses: 2000,
          availableBalance: 190500,
        })
      );

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('₹1,91,500.00')).toBeInTheDocument();
    });

    // Simulate a transaction/group mutation dispatching the real-time event
    await act(async () => {
      window.dispatchEvent(new Event('settleup:balance-updated'));
    });

    await waitFor(() => {
      expect(screen.getByText('₹1,90,500.00')).toBeInTheDocument();
    });

    expect(getDashboardSummary).toHaveBeenCalledTimes(2);
  });
});
