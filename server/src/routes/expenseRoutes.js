const express = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadReceipt } = require('../middleware/upload');
const { idParamSchema, paginationQuerySchema, uuidSchema } = require('../utils/schemas');
const { ROLES } = require('../utils/constants');
const expenseController = require('../controllers/expenseController');

const router = express.Router();

const createExpenseSchema = {
  body: z.object({
    expense_date: z.string().trim().min(1, 'expense_date is required'),
    amount: z.union([z.string(), z.number()]).refine(
      (val) => String(val).trim().length > 0,
      'amount is required'
    ),
    category_id: uuidSchema,
    remarks: z
      .string()
      .trim()
      .min(3, 'Remarks must be at least 3 characters')
      .max(500, 'Remarks must be at most 500 characters'),
  }),
};

const updateExpenseSchema = {
  params: idParamSchema,
  body: z.object({
    expense_date: z.string().trim().min(1).optional(),
    amount: z.union([z.string(), z.number()]).optional(),
    category_id: uuidSchema.optional(),
    remarks: z
      .string()
      .trim()
      .min(3, 'Remarks must be at least 3 characters')
      .max(500, 'Remarks must be at most 500 characters')
      .optional(),
  }),
};

const listExpensesSchema = {
  query: paginationQuerySchema.extend({
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
    category: uuidSchema.optional(),
    category_id: uuidSchema.optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD').optional(),
    from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from_date must be YYYY-MM-DD').optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD').optional(),
    to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to_date must be YYYY-MM-DD').optional(),
    search: z.string().trim().max(100).optional(),
  }),
};

const cancelExpenseSchema = {
  params: idParamSchema,
  body: z
    .object({
      remarks: z.string().trim().max(500).optional(),
    })
    .optional(),
};

router.use(authenticate);

router.post(
  '/',
  authorize(ROLES.USER),
  uploadReceipt.single('receipt'),
  validate(createExpenseSchema),
  expenseController.createExpense
);

router.get(
  '/',
  authorize(ROLES.USER),
  validate(listExpensesSchema),
  expenseController.listOwnExpenses
);

router.get(
  '/:id',
  validate({ params: idParamSchema }),
  expenseController.getExpenseById
);

router.patch(
  '/:id',
  authorize(ROLES.USER),
  validate({ params: idParamSchema }),
  uploadReceipt.single('receipt'),
  validate(updateExpenseSchema),
  expenseController.updateExpense
);

router.post(
  '/:id/cancel',
  authorize(ROLES.USER),
  validate(cancelExpenseSchema),
  expenseController.cancelExpense
);

router.get(
  '/:id/receipt',
  validate({ params: idParamSchema }),
  expenseController.getExpenseReceipt
);

router.get(
  '/:id/history',
  validate({ params: idParamSchema }),
  expenseController.getExpenseHistory
);

module.exports = router;
