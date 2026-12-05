const express = require('express');
const { z } = require('zod');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { idParamSchema, paginationQuerySchema, uuidSchema } = require('../utils/schemas');
const { ROLES } = require('../utils/constants');
const adminUserController = require('../controllers/adminUserController');
const categoryController = require('../controllers/categoryController');
const adminExpenseController = require('../controllers/adminExpenseController');

const router = express.Router();

const listUsersSchema = {
  query: paginationQuerySchema.extend({
    role: z.enum(['admin', 'manager', 'user']).optional(),
    is_active: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    search: z.string().trim().max(100).optional(),
  }),
};

const createUserSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Valid email is required'),
    role: z.enum(['admin', 'manager', 'user']),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .optional(),
    manager_id: uuidSchema.nullable().optional(),
  }),
};

const updateUserSchema = {
  params: idParamSchema,
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().optional(),
    role: z.enum(['admin', 'manager', 'user']).optional(),
    manager_id: uuidSchema.nullable().optional(),
    is_active: z.boolean().optional(),
    password: z.string().min(8).max(128).optional(),
  }),
};

const createCategorySchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(60),
  }),
};

const updateCategorySchema = {
  params: idParamSchema,
  body: z
    .object({
      name: z.string().trim().min(2).max(60).optional(),
      is_active: z.boolean().optional(),
    })
    .refine((data) => data.name !== undefined || data.is_active !== undefined, {
      message: 'At least one field (name or is_active) must be provided',
    }),
};

const adminExpenseFilterFields = {
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  user: uuidSchema.optional(),
  user_id: uuidSchema.optional(),
  manager: uuidSchema.optional(),
  manager_id: uuidSchema.optional(),
  category: uuidSchema.optional(),
  category_id: uuidSchema.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD').optional(),
  from_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from_date must be YYYY-MM-DD').optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD').optional(),
  to_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to_date must be YYYY-MM-DD').optional(),
  min_amount: z.coerce.number().min(0).optional(),
  max_amount: z.coerce.number().min(0).optional(),
  search: z.string().trim().max(100).optional(),
};

const listAdminExpensesSchema = {
  query: paginationQuerySchema.extend(adminExpenseFilterFields),
};

const exportAdminExpensesSchema = {
  query: z.object(adminExpenseFilterFields),
};

router.use(authenticate, authorize(ROLES.ADMIN));

// Users
router.get('/users', validate(listUsersSchema), adminUserController.listUsers);
router.post('/users', validate(createUserSchema), adminUserController.createUser);
router.patch('/users/:id', validate(updateUserSchema), adminUserController.updateUser);

// Categories
router.get('/categories', categoryController.listAllCategories);
router.post('/categories', validate(createCategorySchema), categoryController.createCategory);
router.patch(
  '/categories/:id',
  validate(updateCategorySchema),
  categoryController.updateCategory
);

// Insights & Expenses
router.get('/insights', adminExpenseController.getInsights);
router.get(
  '/expenses',
  validate(listAdminExpensesSchema),
  adminExpenseController.listExpenses
);
router.get(
  '/expenses/export',
  validate(exportAdminExpensesSchema),
  adminExpenseController.exportExpensesCsv
);

module.exports = router;
