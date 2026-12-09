import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Transactions from '../pages/Transactions';
import { getTransactions } from '../services/transactionService';

vi.mock('../services/transactionService', () => ({
  getTransactions: vi.fn(),
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
}));

vi.mock('../services/groupService', () => ({
  deleteGroupExpense: vi.fn(),
}));

vi.mock('../components/TransactionForm', () => ({
  default: () => <div>Transaction Form</div>,
}));

vi.mock('../components/TransactionList', () => ({
  default: ({ transactions }) => (
    <div data-testid="transaction-list">
      {transactions.length === 0
        ? 'No transactions to display'
        : transactions.map((txn) => (
            <div key={txn._id}>{txn.description}</div>
          ))}
    </div>
  ),
}));

vi.mock('../components/ConfirmModal', () => ({
  default: () => null,
}));

vi.mock('../components/LoadingSpinner', () => ({
  default: () => <div>Loading...</div>,
}));

const mockTransactions = [
  {
    _id: '1',
    description: 'Grocery Shopping',
    amount: 1500,
    category: 'Groceries',
    type: 'expense',
    date: '2026-12-01',
  },
  {
    _id: '2',
    description: 'Monthly Salary',
    amount: 25000,
    category: 'Salary',
    type: 'income',
    date: '2026-12-02',
  },
];

const renderPage = () =>
  render(
    <MemoryRouter>
      <Transactions />
    </MemoryRouter>
  );

describe('Transactions Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTransactions.mockResolvedValue({
      data: { data: mockTransactions },
    });
  });

  // Test Case 1: Page Rendering
  it('renders the transaction page with heading and controls', async () => {
    renderPage();

    expect(
      screen.getByRole('heading', { name: /your money diary/i })
    ).toBeInTheDocument();

    expect(screen.getByText('Log money in')).toBeInTheDocument();
    expect(screen.getByText('Log a spend')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('Search descriptions...')
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(getTransactions).toHaveBeenCalled();
    });
  });

  // Test Case 2: Transaction Display
  it('displays transactions fetched from the API', async () => {
    renderPage();

    expect(
      await screen.findByText('Grocery Shopping')
    ).toBeInTheDocument();

    expect(screen.getByText('Monthly Salary')).toBeInTheDocument();
    expect(screen.getByText('2 records')).toBeInTheDocument();
  });

  // Test Case 3: Search Functionality
  it('filters transactions using the search input', async () => {
    renderPage();

    await screen.findByText('Grocery Shopping');

    const searchInput = screen.getByPlaceholderText(
      'Search descriptions...'
    );

    fireEvent.change(searchInput, {
      target: { value: 'Grocery' },
    });

    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: 'Grocery',
        })
      );
    });
  });

  // Test Case 4: Transaction Type Filter
  it('filters transactions by selected transaction type', async () => {
    renderPage();

    await screen.findByText('Grocery Shopping');

    const typeFilter = screen.getAllByRole('combobox')[0];

    fireEvent.change(typeFilter, {
      target: { value: 'income' },
    });

    await waitFor(() => {
      expect(getTransactions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          type: 'income',
        })
      );
    });
  });

  // Test Case 5: Empty State
  it('displays an empty state when no transactions are available', async () => {
    getTransactions.mockResolvedValue({
      data: { data: [] },
    });

    renderPage();

    expect(
      await screen.findByText('No transactions to display')
    ).toBeInTheDocument();

    expect(screen.getByText('0 records')).toBeInTheDocument();
  });
});