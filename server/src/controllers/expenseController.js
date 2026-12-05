const asyncHandler = require('../utils/asyncHandler');
const expenseService = require('../services/expenseService');

const createExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.createExpense(req.user, req.body, req.file);
  res.status(201).json({ expense });
});

const listOwnExpenses = asyncHandler(async (req, res) => {
  const result = await expenseService.listOwnExpenses(req.user.id, req.query);
  res.status(200).json(result);
});

const getExpenseById = asyncHandler(async (req, res) => {
  const expense = await expenseService.getExpenseById(req.params.id, req.user);
  res.status(200).json({ expense });
});

const updateExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.updateOwnPendingExpense(
    req.params.id,
    req.user,
    req.body,
    req.file
  );
  res.status(200).json({ expense });
});

const cancelExpense = asyncHandler(async (req, res) => {
  const expense = await expenseService.cancelOwnPendingExpense(
    req.params.id,
    req.user,
    req.body?.remarks
  );
  res.status(200).json({ expense });
});

const getExpenseReceipt = asyncHandler(async (req, res) => {
  const result = await expenseService.getReceiptSignedUrl(req.params.id, req.user);
  res.status(200).json(result);
});

const getExpenseHistory = asyncHandler(async (req, res) => {
  const history = await expenseService.getExpenseHistory(req.params.id, req.user);
  res.status(200).json({ data: history });
});

module.exports = {
  createExpense,
  listOwnExpenses,
  getExpenseById,
  updateExpense,
  cancelExpense,
  getExpenseReceipt,
  getExpenseHistory,
};
