const asyncHandler = require('../utils/asyncHandler');
const categoryService = require('../services/categoryService');

const listActiveCategories = asyncHandler(async (_req, res) => {
  const categories = await categoryService.listCategories({ activeOnly: true });
  res.status(200).json({ data: categories });
});

const listAllCategories = asyncHandler(async (_req, res) => {
  const categories = await categoryService.listCategories({ activeOnly: false });
  res.status(200).json({ data: categories });
});

const createCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.createCategory(req.body);
  res.status(201).json({ category });
});

const updateCategory = asyncHandler(async (req, res) => {
  const category = await categoryService.updateCategory(req.params.id, req.body);
  res.status(200).json({ category });
});

module.exports = {
  listActiveCategories,
  listAllCategories,
  createCategory,
  updateCategory,
};
