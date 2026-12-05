const asyncHandler = require('../utils/asyncHandler');
const adminExpenseService = require('../services/adminExpenseService');

const listExpenses = asyncHandler(async (req, res) => {
  const result = await adminExpenseService.listAdminExpenses(req.query);
  res.status(200).json(result);
});

const exportExpensesCsv = asyncHandler(async (req, res) => {
  await adminExpenseService.streamExpensesCsv(req.query, res);
});

const getInsights = asyncHandler(async (_req, res) => {
  const insights = await adminExpenseService.getAdminInsights();
  res.status(200).json(insights);
});

module.exports = {
  listExpenses,
  exportExpensesCsv,
  getInsights,
};
