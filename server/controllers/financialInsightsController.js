// controllers/financialInsightsController.js
// Protected financial analytics & recommendation endpoints scoped strictly to req.user._id

const { buildUserFinancialContext } = require('../services/financialAnalyticsService');
const { generateFinancialSuggestions } = require('../services/recommendationEngine');

// ── GET /api/financial-insights/summary?month=YYYY-MM ────────────────────────
const getInsightsSummary = async (req, res, next) => {
  try {
    const context = await buildUserFinancialContext(req.user._id, req.query.month, 6);
    res.json({
      success: true,
      data: {
        month: context.month,
        label: context.label,
        summary: context.summary,
        highestCategory: context.summary.highestCategory,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/financial-insights/categories?month=YYYY-MM ─────────────────────
const getInsightsCategories = async (req, res, next) => {
  try {
    const context = await buildUserFinancialContext(req.user._id, req.query.month, 6);
    res.json({
      success: true,
      data: {
        month: context.month,
        label: context.label,
        combinedSpending: context.summary.combinedSpending,
        categories: context.categories,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/financial-insights/trends?month=YYYY-MM&months=6 ────────────────
const getInsightsTrends = async (req, res, next) => {
  try {
    const months = Math.min(12, Math.max(2, parseInt(req.query.months, 10) || 6));
    const context = await buildUserFinancialContext(req.user._id, req.query.month, months);
    res.json({
      success: true,
      data: {
        month: context.month,
        trends: context.trends,
      },
    });
  } catch (err) {
    next(err);
  }
};

// ── GET /api/financial-insights/suggestions?month=YYYY-MM ────────────────────
const getInsightsSuggestions = async (req, res, next) => {
  try {
    const context = await buildUserFinancialContext(req.user._id, req.query.month, 6);
    const suggestions = await generateFinancialSuggestions(context);
    res.json({
      success: true,
      data: {
        month: context.month,
        label: context.label,
        suggestions,
      },
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getInsightsSummary,
  getInsightsCategories,
  getInsightsTrends,
  getInsightsSuggestions,
};
