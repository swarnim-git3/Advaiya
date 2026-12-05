const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');

async function listCategories({ activeOnly = true } = {}) {
  const supabase = getSupabase();

  let query = supabase
    .from('categories')
    .select('id, name, is_active, created_at, updated_at')
    .order('name', { ascending: true });

  if (activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch categories');
  }

  return data || [];
}

async function createCategory({ name }) {
  const supabase = getSupabase();
  const trimmedName = name.trim();

  const { data: existing, error: checkErr } = await supabase
    .from('categories')
    .select('id')
    .ilike('name', trimmedName)
    .maybeSingle();

  if (checkErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to validate category name');
  }

  if (existing) {
    throw new AppError(409, 'DUPLICATE_CATEGORY', 'Category already exists');
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({ name: trimmedName, is_active: true })
    .select('id, name, is_active, created_at, updated_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(409, 'DUPLICATE_CATEGORY', 'Category already exists');
    }
    throw new AppError(500, 'DB_ERROR', 'Failed to create category');
  }

  return data;
}

async function updateCategory(categoryId, updates) {
  const supabase = getSupabase();

  const { data: existing, error: fetchErr } = await supabase
    .from('categories')
    .select('id, name, is_active')
    .eq('id', categoryId)
    .maybeSingle();

  if (fetchErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to load category');
  }

  if (!existing) {
    throw new AppError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  }

  const patch = {};
  if (updates.name !== undefined) {
    const trimmedName = updates.name.trim();
    const { data: clash } = await supabase
      .from('categories')
      .select('id')
      .ilike('name', trimmedName)
      .neq('id', categoryId)
      .maybeSingle();

    if (clash) {
      throw new AppError(409, 'DUPLICATE_CATEGORY', 'Category already exists');
    }
    patch.name = trimmedName;
  }

  if (updates.is_active !== undefined) {
    patch.is_active = updates.is_active;
  }

  const { data, error } = await supabase
    .from('categories')
    .update(patch)
    .eq('id', categoryId)
    .select('id, name, is_active, created_at, updated_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new AppError(409, 'DUPLICATE_CATEGORY', 'Category already exists');
    }
    throw new AppError(500, 'DB_ERROR', 'Failed to update category');
  }

  return data;
}

module.exports = {
  listCategories,
  createCategory,
  updateCategory,
};
