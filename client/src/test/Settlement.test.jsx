// src/test/Settlement.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Settlement from '../pages/Settlement';
import {
  getGroups,
  getGroup,
  getGroupSettlement,
} from '../services/groupService';

vi.mock('../services/groupService', () => ({
  getGroups: vi.fn(),
  getGroup: vi.fn(),
  getGroupSettlement: vi.fn(),
  markPayment: vi.fn(),
  reversePayment: vi.fn(),
}));

function renderSettlement(props = {}) {
  return render(
    <MemoryRouter>
      <Settlement {...props} />
    </MemoryRouter>
  );
}

describe('Settlement Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Test 1: displays skeleton loader while fetching groups', () => {
    getGroups.mockReturnValue(new Promise(() => {}));

    renderSettlement({ onToast: vi.fn() });

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.getByLabelText('Loading')).toBeInTheDocument();
  });

  it('Test 2: stops loading and displays No Groups Yet! empty state when user has no groups', async () => {
    getGroups.mockResolvedValue({
      data: { success: true, count: 0, data: [] },
    });

    renderSettlement({ onToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /no groups yet!/i })).toBeInTheDocument();
    });

    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /You haven't created or joined any groups yet\. Create a group or join an existing one to start managing shared expenses and settling balances\./i
      )
    ).toBeInTheDocument();

    const createBtn = screen.getByRole('link', { name: /create your first group/i });
    expect(createBtn).toBeInTheDocument();
    expect(createBtn).toHaveAttribute('href', '/groups?create=true');
  });

  it('Test 3: renders active group settlement plan when groups exist with pending balances', async () => {
    const groupObj = {
      _id: 'g1',
      name: 'Goa Trip 2026',
      members: [
        { _id: 'u1', name: 'Prachi Sharma', email: 'prachi@test.com' },
        { _id: 'u2', name: 'Rishab Verma', email: 'rishab@test.com' },
      ],
    };

    getGroups.mockResolvedValue({ data: { success: true, data: [groupObj] } });
    getGroup.mockResolvedValue({ data: { success: true, data: groupObj } });
    getGroupSettlement.mockResolvedValue({
      data: {
        success: true,
        data: {
          group: { _id: 'g1', name: 'Goa Trip 2026' },
          netBalances: { u1: 1500, u2: -1500 },
          transactions: [
            { from: 'u2', fromName: 'Rishab Verma', to: 'u1', toName: 'Prachi Sharma', amount: 1500 },
          ],
          paymentHistory: [],
          totalExpenses: 1,
        },
      },
    });

    renderSettlement({ onToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Goa Trip 2026' })).toBeInTheDocument();
    });

    expect(screen.queryByRole('heading', { name: /no groups yet!/i })).not.toBeInTheDocument();
    expect(screen.getByText('₹1,500.00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /mark paid/i })).toBeInTheDocument();
  });

  it('Test 4: displays "You\'re all settled up!" when groups exist and no settlements are pending', async () => {
    const groupObj = {
      _id: 'g2',
      name: 'Flat 402',
      members: [
        { _id: 'u1', name: 'Prachi Sharma', email: 'prachi@test.com' },
        { _id: 'u2', name: 'Sanchita Roy', email: 'sanchita@test.com' },
      ],
    };

    getGroups.mockResolvedValue({ data: { success: true, data: [groupObj] } });
    getGroup.mockResolvedValue({ data: { success: true, data: groupObj } });
    getGroupSettlement.mockResolvedValue({
      data: {
        success: true,
        data: {
          group: { _id: 'g2', name: 'Flat 402' },
          netBalances: { u1: 0, u2: 0 },
          transactions: [],
          paymentHistory: [],
          totalExpenses: 2,
        },
      },
    });

    renderSettlement({ onToast: vi.fn() });

    await waitFor(() => {
      expect(screen.getByText("You're all settled up!")).toBeInTheDocument();
    });

    expect(screen.queryByRole('heading', { name: /no groups yet!/i })).not.toBeInTheDocument();
  });

  it('Test 5: stops loading and displays retry state if fetching groups fails', async () => {
    const onToast = vi.fn();
    getGroups.mockRejectedValue({
      response: { data: { message: 'Network error loading groups.' } },
    });

    renderSettlement({ onToast });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /could not load settlements/i })).toBeInTheDocument();
    });

    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(screen.getByText('Network error loading groups.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    expect(onToast).toHaveBeenCalledWith('Network error loading groups.', 'error');
  });
});
