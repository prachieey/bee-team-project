// src/services/transactionService.js
import api from './api';

const notifyBalanceUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('settleup:balance-updated'));
  }
};

export const getTransactions = (params) => api.get('/transactions', { params });

export const createTransaction = async (data) => {
  const res = await api.post('/transactions', data);
  notifyBalanceUpdated();
  return res;
};

export const updateTransaction = async (id, data) => {
  const res = await api.put(`/transactions/${id}`, data);
  notifyBalanceUpdated();
  return res;
};

export const deleteTransaction = async (id) => {
  const res = await api.delete(`/transactions/${id}`);
  notifyBalanceUpdated();
  return res;
};
