// routes/dashboard.js
const express = require('express');
const router  = express.Router();
const { getDashboardSummary, updateOpeningBalance } = require('../controllers/dashboardController');
const { protect } = require('../middleware/auth');

router.get('/summary', protect, getDashboardSummary);
router.put('/opening-balance', protect, updateOpeningBalance);

module.exports = router;
