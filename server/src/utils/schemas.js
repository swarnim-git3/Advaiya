const { z } = require('zod');

const uuidSchema = z.string().uuid('Must be a valid UUID');

const idParamSchema = z.object({
  id: uuidSchema,
});

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = {
  uuidSchema,
  idParamSchema,
  paginationQuerySchema,
};
