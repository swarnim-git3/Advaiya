const asyncHandler = require('../utils/asyncHandler');
const managerService = require('../services/managerService');

const listExpenses = asyncHandler(async (req, res) => {
  const result = await managerService.listManagerExpenses(req.user.id, req.query);
  res.status(200).json(result);
});

const approveExpense = asyncHandler(async (req, res) => {
  const expense = await managerService.decideExpense(
    req.params.id,
    req.user.id,
    'approve',
    req.body?.remarks
  );
  res.status(200).json({ expense });
});

const rejectExpense = asyncHandler(async (req, res) => {
  const expense = await managerService.decideExpense(
    req.params.id,
    req.user.id,
    'reject',
    req.body.remarks
  );
  res.status(200).json({ expense });
});

const getStats = asyncHandler(async (req, res) => {
  const stats = await managerService.getManagerStats(req.user.id);
  res.status(200).json(stats);
});

module.exports = {
  listExpenses,
  approveExpense,
  rejectExpense,
  getStats,
};
