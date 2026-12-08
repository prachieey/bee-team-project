// src/services/groupService.js
import api from './api';

const notifyBalanceUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('settleup:balance-updated'));
  }
};

// Groups
export const getGroups      = ()                => api.get('/groups');
export const createGroup    = (data)            => api.post('/groups', data);
export const getGroup       = (id)              => api.get(`/groups/${id}`);
export const updateGroup    = (id, data)        => api.put(`/groups/${id}`, data);
export const addGroupMember = (groupId, userId) => api.post(`/groups/${groupId}/members`, { userId });
export const deleteGroup    = async (id)        => {
  const res = await api.delete(`/groups/${id}`);
  notifyBalanceUpdated();
  return res;
};

// Group Expenses
export const getGroupExpenses = (groupId, { includeDeleted = false } = {}) =>
  api.get(`/groups/${groupId}/expenses${includeDeleted ? '?includeDeleted=true' : ''}`);

export const createGroupExpense = async (groupId, data) => {
  const res = await api.post(`/groups/${groupId}/expenses`, data);
  notifyBalanceUpdated();
  return res;
};

export const updateGroupExpense = async (groupId, expId, data) => {
  const res = await api.put(`/groups/${groupId}/expenses/${expId}`, data);
  notifyBalanceUpdated();
  return res;
};

export const deleteGroupExpense = async (groupId, expId) => {
  const res = await api.delete(`/groups/${groupId}/expenses/${expId}`);
  notifyBalanceUpdated();
  return res;
};

// Settlement
export const getSettlement      = (groupId) => api.get(`/groups/${groupId}/settlement`);
export const getGroupSettlement = (groupId) => api.get(`/groups/${groupId}/settlement`);

// Record payment settlement
export const markPayment = async (groupId, payload) => {
  const res = await api.post(`/groups/${groupId}/settlement/pay`, payload);
  notifyBalanceUpdated();
  return res;
};

// Reverse / delete a recorded settlement payment
export const reversePayment = async (groupId, paymentId) => {
  const res = await api.delete(`/groups/${groupId}/settlement/pay/${paymentId}`);
  notifyBalanceUpdated();
  return res;
};
