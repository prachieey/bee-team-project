// routes/financialInsights.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getInsightsSummary,
  getInsightsCategories,
  getInsightsTrends,
  getInsightsSuggestions,
} = require('../controllers/financialInsightsController');

router.use(protect);

router.get('/summary', getInsightsSummary);
router.get('/categories', getInsightsCategories);
router.get('/trends', getInsightsTrends);
router.get('/suggestions', getInsightsSuggestions);

module.exports = router;
