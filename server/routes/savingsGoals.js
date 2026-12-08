// routes/savingsGoals.js
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const {
  getSavingsGoals,
  createSavingsGoal,
  updateSavingsGoal,
  addContribution,
  deleteSavingsGoal,
} = require('../controllers/savingsGoalController');

router.use(protect);

router.route('/')
  .get(getSavingsGoals)
  .post(createSavingsGoal);

router.route('/:id')
  .patch(updateSavingsGoal)
  .put(updateSavingsGoal)
  .delete(deleteSavingsGoal);

router.post('/:id/contributions', addContribution);

module.exports = router;
