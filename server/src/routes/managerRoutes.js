const express = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { idParamSchema, paginationQuerySchema, uuidSchema } = require('../utils/schemas');
const { ROLES } = require('../utils/constants');
const managerController = require('../controllers/managerController');

const router = express.Router();

const listManagerExpensesSchema = {
  query: paginationQuerySchema.extend({
    status: z
      .enum(['pending', 'approved', 'rejected', 'cancelled', 'all'])
      .default('pending'),
    category: uuidSchema.optional(),
    category_id: uuidSchema.optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD').optional(),
    from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from_date must be YYYY-MM-DD').optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD').optional(),
    to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to_date must be YYYY-MM-DD').optional(),
    search: z.string().trim().max(100).optional(),
  }),
};

const approveSchema = {
  params: idParamSchema,
  body: z
    .object({
      remarks: z.string().trim().max(500).optional(),
    })
    .optional(),
};

const rejectSchema = {
  params: idParamSchema,
  body: z.object({
    remarks: z
      .string({ required_error: 'Rejection remarks are required' })
      .trim()
      .min(3, 'Rejection remarks must be at least 3 characters')
      .max(500, 'Rejection remarks must be at most 500 characters'),
  }),
};

router.use(authenticate, authorize(ROLES.MANAGER));

router.get(
  '/expenses',
  validate(listManagerExpensesSchema),
  managerController.listExpenses
);

router.post(
  '/expenses/:id/approve',
  validate(approveSchema),
  managerController.approveExpense
);

router.post(
  '/expenses/:id/reject',
  validate(rejectSchema),
  managerController.rejectExpense
);

router.get('/stats', managerController.getStats);

module.exports = router;
