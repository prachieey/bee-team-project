// src/test/Groups.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Groups from '../pages/Groups';
import { getGroups, createGroup } from '../services/groupService';

vi.mock('../services/groupService', () => ({
  getGroups: vi.fn(),
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: '6756a1b2c3d4e5f678900001',
      name: 'Prachi Sharma',
      email: 'prachi@settleup.app',
    },
  }),
}));

function renderGroups(initialEntry = '/groups', props = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Groups onToast={vi.fn()} {...props} />
    </MemoryRouter>
  );
}

describe('Groups Page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('Test 1: displays updated email/User ID placeholder and helper text in Create Group form', async () => {
    getGroups.mockResolvedValue({ data: { success: true, data: [] } });

    renderGroups('/groups?create=true');

    await waitFor(() => {
      expect(
        screen.getByPlaceholderText('Enter friend email addresses or User IDs')
      ).toBeInTheDocument();
    });

    expect(
      screen.getByText(
        'You can add friends using their registered email address or User ID. Separate multiple entries with commas.'
      )
    ).toBeInTheDocument();
  });

  it('Test 2: sends multiple comma-separated email addresses as memberEmails when creating a group', async () => {
    getGroups.mockResolvedValue({ data: { success: true, data: [] } });
    createGroup.mockResolvedValue({ data: { success: true, data: { _id: 'g1', name: 'Goa Trip' } } });

    renderGroups('/groups?create=true');

    const nameInput = await screen.findByLabelText(/group name/i);
    const membersInput = screen.getByPlaceholderText('Enter friend email addresses or User IDs');

    fireEvent.change(nameInput, { target: { value: 'Goa Trip' } });
    fireEvent.change(membersInput, {
      target: { value: 'rishab@settleup.app, sanchita@settleup.app' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^create group$/i }));

    await waitFor(() => {
      expect(createGroup).toHaveBeenCalledWith({
        name: 'Goa Trip',
        memberIds: [],
        memberEmails: ['rishab@settleup.app', 'sanchita@settleup.app'],
      });
    });
  });

  it('Test 3: supports mixed comma-separated email addresses and User IDs simultaneously', async () => {
    getGroups.mockResolvedValue({ data: { success: true, data: [] } });
    createGroup.mockResolvedValue({ data: { success: true, data: { _id: 'g2', name: 'Flat 402' } } });

    renderGroups('/groups?create=true');

    const nameInput = await screen.findByLabelText(/group name/i);
    const membersInput = screen.getByPlaceholderText('Enter friend email addresses or User IDs');

    fireEvent.change(nameInput, { target: { value: 'Flat 402' } });
    fireEvent.change(membersInput, {
      target: { value: 'rishab@settleup.app, 6756a1b2c3d4e5f678901234, prachi@settleup.app' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^create group$/i }));

    await waitFor(() => {
      expect(createGroup).toHaveBeenCalledWith({
        name: 'Flat 402',
        memberIds: ['6756a1b2c3d4e5f678901234'],
        memberEmails: ['rishab@settleup.app'],
      });
    });
  });

  it('Test 4: validates empty group name before submitting', async () => {
    getGroups.mockResolvedValue({ data: { success: true, data: [] } });

    renderGroups('/groups?create=true');

    await screen.findByLabelText(/group name/i);
    fireEvent.click(screen.getByRole('button', { name: /^create group$/i }));

    expect(screen.getByText('Group name is required.')).toBeInTheDocument();
    expect(createGroup).not.toHaveBeenCalled();
  });

  it('Test 5: renders existing groups directory when groups are returned', async () => {
    getGroups.mockResolvedValue({
      data: {
        success: true,
        data: [
          {
            _id: 'g1',
            name: 'Weekend Outing',
            createdBy: { _id: '6756a1b2c3d4e5f678900001', name: 'Prachi Sharma' },
            members: [
              { _id: '6756a1b2c3d4e5f678900001', name: 'Prachi Sharma' },
              { _id: '6756a1b2c3d4e5f678900002', name: 'Rishab Verma' },
            ],
            createdAt: '2026-12-01T00:00:00.000Z',
          },
        ],
      },
    });

    renderGroups('/groups');

    await waitFor(() => {
      expect(screen.getByText('Weekend Outing')).toBeInTheDocument();
    });
  });

  it('Test 6: copies logged-in User ID without rendering duplicate empty-state CTA, while top-right Start a group opens form', async () => {
    getGroups.mockResolvedValue({ data: { success: true, data: [] } });
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    renderGroups('/groups');

    const copyBtn = await screen.findByRole('button', { name: /copy user id/i });
    expect(screen.getByText('6756a1b2c3d4e5f678900001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start your first group/i })).not.toBeInTheDocument();

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('6756a1b2c3d4e5f678900001');
      expect(screen.getByText('Copied!')).toBeInTheDocument();
    });

    const topStartBtn = screen.getByRole('button', { name: /start a group/i });
    fireEvent.click(topStartBtn);

    const groupNameInput = await screen.findByLabelText(/group name/i);
    expect(groupNameInput).toBeInTheDocument();
  });
});
