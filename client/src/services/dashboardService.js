// src/services/dashboardService.js
import api from './api';

export const getDashboardSummary = () => api.get('/dashboard/summary');

export const updateOpeningBalance = async (openingBalance) => {
  const res = await api.put('/dashboard/opening-balance', { openingBalance });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('settleup:balance-updated'));
  }
  return res;
};
