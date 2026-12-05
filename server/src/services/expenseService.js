const crypto = require('crypto');
const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const {
  ALLOWED_RECEIPT_MIME_TYPES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AGE_DAYS,
  MAX_EXPENSE_AMOUNT,
  RECEIPT_BUCKET,
  ROLES,
  SIGNED_URL_TTL_SECONDS,
} = require('../utils/constants');
const { sanitizeSearchTerm } = require('../utils/sanitize');
const {
  formatDateInTimeZone,
  isValidCalendarDate,
  shiftDateString,
} = require('../utils/date');

const EXPENSE_SELECT = `
  id,
  user_id,
  manager_id,
  category_id,
  expense_date,
  amount,
  remarks,
  receipt_path,
  status,
  reviewed_by,
  reviewed_at,
  review_remarks,
  created_at,
  updated_at
`;

function validateExpenseDateBusinessRules(dateStr) {
  if (!isValidCalendarDate(dateStr)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      [{ field: 'expense_date', message: 'expense_date must be a valid YYYY-MM-DD date' }]
    );
  }

  const today = formatDateInTimeZone(new Date());
  const minDate = shiftDateString(today, -MAX_EXPENSE_AGE_DAYS);

  if (dateStr > today) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      [{ field: 'expense_date', message: 'expense_date cannot be in the future' }]
    );
  }

  if (dateStr < minDate) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      [
        {
          field: 'expense_date',
          message: `expense_date cannot be older than ${MAX_EXPENSE_AGE_DAYS} days`,
        },
      ]
    );
  }
}

function parseAndValidateAmount(rawAmount) {
  const str = String(rawAmount ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      [{ field: 'amount', message: 'amount must be a positive number with up to 2 decimal places' }]
    );
  }

  const num = Number(str);
  if (!Number.isFinite(num) || num <= 0 || num > MAX_EXPENSE_AMOUNT) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      [
        {
          field: 'amount',
          message: `amount must be greater than 0 and at most ${MAX_EXPENSE_AMOUNT}`,
        },
      ]
    );
  }

  return num.toFixed(2);
}

async function assertActiveCategory(supabase, categoryId) {
  const { data: category, error } = await supabase
    .from('categories')
    .select('id, name, is_active')
    .eq('id', categoryId)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to validate category');
  }

  if (!category) {
    throw new AppError(400, 'INVALID_CATEGORY', 'Selected category does not exist');
  }

  if (!category.is_active) {
    throw new AppError(400, 'INACTIVE_CATEGORY', 'Selected category is inactive');
  }

  return category;
}

function assertValidReceiptMagicBytes(file) {
  const buf = file?.buffer;
  if (!Buffer.isBuffer(buf) || buf.length < 5) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Receipt file is empty or corrupted'
    );
  }

  const mime = file.mimetype;
  if (mime === 'image/jpeg') {
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (!isJpeg) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'File contents do not match a valid JPEG image'
      );
    }
    return;
  }

  if (mime === 'image/png') {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const isPng = buf.length >= 8 && pngSig.every((b, idx) => buf[idx] === b);
    if (!isPng) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'File contents do not match a valid PNG image'
      );
    }
    return;
  }

  if (mime === 'application/pdf') {
    const isPdf = buf.subarray(0, 5).toString('ascii') === '%PDF-';
    if (!isPdf) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'File contents do not match a valid PDF document'
      );
    }
    return;
  }

  throw new AppError(
    400,
    'INVALID_FILE_TYPE',
    'Only JPG, PNG, and PDF receipts are allowed'
  );
}

async function uploadReceiptFile(supabase, userId, file) {
  const ext = ALLOWED_RECEIPT_MIME_TYPES[file.mimetype];
  if (!ext) {
    throw new AppError(
      400,
      'INVALID_FILE_TYPE',
      'Only JPG, PNG, and PDF receipts are allowed'
    );
  }

  assertValidReceiptMagicBytes(file);

  const objectPath = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .upload(objectPath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (error) {
    throw new AppError(500, 'STORAGE_UPLOAD_FAILED', 'Failed to upload receipt file');
  }

  return objectPath;
}

async function removeReceiptFileQuietly(supabase, objectPath) {
  if (!objectPath) return;
  try {
    await supabase.storage.from(RECEIPT_BUCKET).remove([objectPath]);
  } catch {
    // Best-effort cleanup; avoid masking primary response
  }
}

async function insertAuditLog(supabase, { expenseId, actorId, action, fromStatus, toStatus, note }) {
  const { error } = await supabase.from('expense_audit_log').insert({
    expense_id: expenseId,
    actor_id: actorId,
    action,
    from_status: fromStatus,
    to_status: toStatus,
    note: note || null,
  });

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to record expense audit log');
  }
}

async function enrichExpenses(supabase, expenses) {
  if (!expenses || expenses.length === 0) return [];

  const userIds = new Set();
  const categoryIds = new Set();

  for (const exp of expenses) {
    if (exp.user_id) userIds.add(exp.user_id);
    if (exp.manager_id) userIds.add(exp.manager_id);
    if (exp.reviewed_by) userIds.add(exp.reviewed_by);
    if (exp.category_id) categoryIds.add(exp.category_id);
  }

  const [{ data: users, error: userErr }, { data: categories, error: catErr }] =
    await Promise.all([
      supabase
        .from('users')
        .select('id, name, email, role')
        .in('id', [...userIds]),
      supabase
        .from('categories')
        .select('id, name, is_active')
        .in('id', [...categoryIds]),
    ]);

  if (userErr || catErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to load expense relations');
  }

  const userMap = Object.fromEntries((users || []).map((u) => [u.id, u]));
  const catMap = Object.fromEntries((categories || []).map((c) => [c.id, c]));

  return expenses.map((exp) => ({
    ...exp,
    user: userMap[exp.user_id] || null,
    manager: userMap[exp.manager_id] || null,
    reviewer: exp.reviewed_by ? userMap[exp.reviewed_by] || null : null,
    category: catMap[exp.category_id] || null,
  }));
}

function assertExpenseAccess(expense, currentUser) {
  if (currentUser.role === ROLES.ADMIN) return;
  if (expense.user_id === currentUser.id) return;
  if (
    currentUser.role === ROLES.MANAGER &&
    expense.manager_id === currentUser.id
  ) {
    return;
  }

  throw new AppError(403, 'FORBIDDEN', 'You do not have access to this expense');
}

async function getRawExpenseOrThrow(supabase, expenseId) {
  const { data: expense, error } = await supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .eq('id', expenseId)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch expense');
  }

  if (!expense) {
    throw new AppError(404, 'EXPENSE_NOT_FOUND', 'Expense not found');
  }

  return expense;
}

async function createExpense(currentUser, body, file) {
  const supabase = getSupabase();

  if (!currentUser.manager_id) {
    throw new AppError(
      400,
      'NO_MANAGER_ASSIGNED',
      'No approving manager is assigned to your account'
    );
  }

  validateExpenseDateBusinessRules(body.expense_date);
  const formattedAmount = parseAndValidateAmount(body.amount);
  await assertActiveCategory(supabase, body.category_id);

  let receiptPath = null;
  if (file) {
    receiptPath = await uploadReceiptFile(supabase, currentUser.id, file);
  }

  const { data: created, error: insertError } = await supabase
    .from('expenses')
    .insert({
      user_id: currentUser.id,
      manager_id: currentUser.manager_id,
      category_id: body.category_id,
      expense_date: body.expense_date,
      amount: formattedAmount,
      remarks: body.remarks.trim(),
      receipt_path: receiptPath,
      status: EXPENSE_STATUSES.PENDING,
    })
    .select(EXPENSE_SELECT)
    .single();

  if (insertError) {
    await removeReceiptFileQuietly(supabase, receiptPath);
    throw new AppError(500, 'DB_ERROR', 'Failed to submit expense');
  }

  await insertAuditLog(supabase, {
    expenseId: created.id,
    actorId: currentUser.id,
    action: 'submitted',
    fromStatus: null,
    toStatus: EXPENSE_STATUSES.PENDING,
    note: 'Expense request submitted',
  });

  const [enriched] = await enrichExpenses(supabase, [created]);
  return enriched;
}

async function listOwnExpenses(userId, filters) {
  const supabase = getSupabase();
  const { page, limit } = filters;
  const offset = (page - 1) * limit;

  let query = supabase
    .from('expenses')
    .select(EXPENSE_SELECT, { count: 'exact' })
    .eq('user_id', userId);

  if (filters.status) {
    query = query.eq('status', filters.status);
  }

  const categoryId = filters.category || filters.category_id;
  if (categoryId) {
    query = query.eq('category_id', categoryId);
  }

  const fromDate = filters.from || filters.from_date;
  if (fromDate) {
    query = query.gte('expense_date', fromDate);
  }

  const toDate = filters.to || filters.to_date;
  if (toDate) {
    query = query.lte('expense_date', toDate);
  }

  if (filters.search) {
    const clean = sanitizeSearchTerm(filters.search);
    if (clean) {
      query = query.ilike('remarks', `%${clean}%`);
    }
  }

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch expenses');
  }

  const enriched = await enrichExpenses(supabase, data || []);

  return {
    data: enriched,
    total: count || 0,
    page,
    limit,
  };
}

async function getExpenseById(expenseId, currentUser) {
  const supabase = getSupabase();
  const expense = await getRawExpenseOrThrow(supabase, expenseId);
  assertExpenseAccess(expense, currentUser);
  const [enriched] = await enrichExpenses(supabase, [expense]);
  return enriched;
}

async function updateOwnPendingExpense(expenseId, currentUser, body, file) {
  const supabase = getSupabase();
  const existing = await getRawExpenseOrThrow(supabase, expenseId);

  if (existing.user_id !== currentUser.id) {
    throw new AppError(403, 'FORBIDDEN', 'You can only edit your own expenses');
  }

  if (existing.status !== EXPENSE_STATUSES.PENDING) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Only pending expenses can be edited (current status: ${existing.status})`
    );
  }

  const patch = {};

  if (body.expense_date !== undefined) {
    validateExpenseDateBusinessRules(body.expense_date);
    patch.expense_date = body.expense_date;
  }

  if (body.amount !== undefined) {
    patch.amount = parseAndValidateAmount(body.amount);
  }

  if (body.category_id !== undefined) {
    await assertActiveCategory(supabase, body.category_id);
    patch.category_id = body.category_id;
  }

  if (body.remarks !== undefined) {
    patch.remarks = body.remarks.trim();
  }

  let newReceiptPath = null;
  if (file) {
    newReceiptPath = await uploadReceiptFile(supabase, currentUser.id, file);
    patch.receipt_path = newReceiptPath;
  }

  if (Object.keys(patch).length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Provide at least one field or receipt file to update'
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from('expenses')
    .update(patch)
    .eq('id', expenseId)
    .eq('user_id', currentUser.id)
    .eq('status', EXPENSE_STATUSES.PENDING)
    .select(EXPENSE_SELECT)
    .maybeSingle();

  if (updateErr) {
    await removeReceiptFileQuietly(supabase, newReceiptPath);
    throw new AppError(500, 'DB_ERROR', 'Failed to update expense');
  }

  if (!updated) {
    await removeReceiptFileQuietly(supabase, newReceiptPath);
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'Expense is no longer pending and cannot be edited'
    );
  }

  if (newReceiptPath && existing.receipt_path) {
    await removeReceiptFileQuietly(supabase, existing.receipt_path);
  }

  await insertAuditLog(supabase, {
    expenseId,
    actorId: currentUser.id,
    action: 'edited',
    fromStatus: EXPENSE_STATUSES.PENDING,
    toStatus: EXPENSE_STATUSES.PENDING,
    note: 'Expense request edited',
  });

  const [enriched] = await enrichExpenses(supabase, [updated]);
  return enriched;
}

async function cancelOwnPendingExpense(expenseId, currentUser, note) {
  const supabase = getSupabase();
  const existing = await getRawExpenseOrThrow(supabase, expenseId);

  if (existing.user_id !== currentUser.id) {
    throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own expenses');
  }

  if (existing.status !== EXPENSE_STATUSES.PENDING) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Only pending expenses can be cancelled (current status: ${existing.status})`
    );
  }

  const { data: updated, error: updateErr } = await supabase
    .from('expenses')
    .update({ status: EXPENSE_STATUSES.CANCELLED })
    .eq('id', expenseId)
    .eq('user_id', currentUser.id)
    .eq('status', EXPENSE_STATUSES.PENDING)
    .select(EXPENSE_SELECT)
    .maybeSingle();

  if (updateErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to cancel expense');
  }

  if (!updated) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'Expense is no longer pending and cannot be cancelled'
    );
  }

  await insertAuditLog(supabase, {
    expenseId,
    actorId: currentUser.id,
    action: 'cancelled',
    fromStatus: EXPENSE_STATUSES.PENDING,
    toStatus: EXPENSE_STATUSES.CANCELLED,
    note: note || 'Cancelled by requester',
  });

  const [enriched] = await enrichExpenses(supabase, [updated]);
  return enriched;
}

async function getReceiptSignedUrl(expenseId, currentUser) {
  const supabase = getSupabase();
  const expense = await getRawExpenseOrThrow(supabase, expenseId);
  assertExpenseAccess(expense, currentUser);

  if (!expense.receipt_path) {
    throw new AppError(404, 'RECEIPT_NOT_FOUND', 'No receipt attached to this expense');
  }

  const objectPath = expense.receipt_path.replace(/^receipts\//, '');
  const { data, error } = await supabase.storage
    .from(RECEIPT_BUCKET)
    .createSignedUrl(objectPath, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    throw new AppError(
      500,
      'STORAGE_ERROR',
      'Failed to generate signed receipt URL'
    );
  }

  return {
    signedUrl: data.signedUrl,
    expiresIn: SIGNED_URL_TTL_SECONDS,
  };
}

async function getExpenseHistory(expenseId, currentUser) {
  const supabase = getSupabase();
  const expense = await getRawExpenseOrThrow(supabase, expenseId);
  assertExpenseAccess(expense, currentUser);

  const { data: logs, error } = await supabase
    .from('expense_audit_log')
    .select('id, expense_id, actor_id, action, from_status, to_status, note, created_at')
    .eq('expense_id', expenseId)
    .order('created_at', { ascending: true });

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch expense audit history');
  }

  const actorIds = [...new Set((logs || []).map((l) => l.actor_id).filter(Boolean))];
  let actorMap = {};
  if (actorIds.length > 0) {
    const { data: actors, error: actorErr } = await supabase
      .from('users')
      .select('id, name, email, role')
      .in('id', actorIds);

    if (actorErr) {
      throw new AppError(500, 'DB_ERROR', 'Failed to load audit actor details');
    }
    actorMap = Object.fromEntries((actors || []).map((a) => [a.id, a]));
  }

  return (logs || []).map((entry) => ({
    ...entry,
    actor: actorMap[entry.actor_id] || null,
  }));
}

module.exports = {
  EXPENSE_SELECT,
  enrichExpenses,
  insertAuditLog,
  getRawExpenseOrThrow,
  createExpense,
  listOwnExpenses,
  getExpenseById,
  updateOwnPendingExpense,
  cancelOwnPendingExpense,
  getReceiptSignedUrl,
  getExpenseHistory,
};
