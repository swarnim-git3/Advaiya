const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const { EXPENSE_STATUSES } = require('../utils/constants');
const { formatDateInTimeZone } = require('../utils/date');
const { sanitizeSearchTerm } = require('../utils/sanitize');
const {
  EXPENSE_SELECT,
  enrichExpenses,
  getRawExpenseOrThrow,
  insertAuditLog,
} = require('./expenseService');

async function listManagerExpenses(managerId, filters) {
  const supabase = getSupabase();
  const { page, limit } = filters;
  const offset = (page - 1) * limit;
  const statusFilter = filters.status || EXPENSE_STATUSES.PENDING;

  let query = supabase
    .from('expenses')
    .select(EXPENSE_SELECT, { count: 'exact' })
    .eq('manager_id', managerId);

  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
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
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch assigned expenses');
  }

  const enriched = await enrichExpenses(supabase, data || []);

  return {
    data: enriched,
    total: count || 0,
    page,
    limit,
  };
}

async function decideExpense(expenseId, managerId, decision, remarks) {
  const supabase = getSupabase();
  const existing = await getRawExpenseOrThrow(supabase, expenseId);

  if (existing.user_id === managerId) {
    throw new AppError(
      403,
      'SELF_APPROVAL_FORBIDDEN',
      'Managers cannot approve or reject their own expense'
    );
  }

  if (existing.manager_id !== managerId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You are not the assigned manager for this expense'
    );
  }

  if (existing.status !== EXPENSE_STATUSES.PENDING) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Expense has already been ${existing.status} and cannot be modified`
    );
  }

  const nextStatus =
    decision === 'approve' ? EXPENSE_STATUSES.APPROVED : EXPENSE_STATUSES.REJECTED;
  const cleanRemarks = remarks ? remarks.trim() : null;
  const nowIso = new Date().toISOString();

  // Atomic conditional update: only succeeds if still pending for this manager
  const { data: updatedRows, error: updateErr } = await supabase
    .from('expenses')
    .update({
      status: nextStatus,
      reviewed_by: managerId,
      reviewed_at: nowIso,
      review_remarks: cleanRemarks,
    })
    .eq('id', expenseId)
    .eq('manager_id', managerId)
    .eq('status', EXPENSE_STATUSES.PENDING)
    .select(EXPENSE_SELECT);

  if (updateErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to record expense decision');
  }

  if (!updatedRows || updatedRows.length === 0) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      'Expense was already decided or cancelled'
    );
  }

  const updated = updatedRows[0];

  await insertAuditLog(supabase, {
    expenseId,
    actorId: managerId,
    action: nextStatus,
    fromStatus: EXPENSE_STATUSES.PENDING,
    toStatus: nextStatus,
    note: cleanRemarks || `Expense ${nextStatus} by manager`,
  });

  const [enriched] = await enrichExpenses(supabase, [updated]);
  return enriched;
}

async function getManagerStats(managerId) {
  const supabase = getSupabase();

  const todayIst = formatDateInTimeZone(new Date());
  const monthStartIso = new Date(`${todayIst.slice(0, 7)}-01T00:00:00+05:30`).toISOString();

  const [{ data: pendingRows, error: pendErr }, { data: decidedRows, error: decErr }] =
    await Promise.all([
      supabase
        .from('expenses')
        .select('amount')
        .eq('manager_id', managerId)
        .eq('status', EXPENSE_STATUSES.PENDING),
      supabase
        .from('expenses')
        .select('status, amount')
        .eq('manager_id', managerId)
        .in('status', [EXPENSE_STATUSES.APPROVED, EXPENSE_STATUSES.REJECTED])
        .gte('reviewed_at', monthStartIso),
    ]);

  if (pendErr || decErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to compute manager stats');
  }

  const pendingCount = (pendingRows || []).length;
  const totalPendingAmount = Number(
    (pendingRows || []).reduce((sum, r) => sum + Number(r.amount || 0), 0).toFixed(2)
  );

  let approvedThisMonth = 0;
  let rejectedThisMonth = 0;
  let approvedAmountThisMonth = 0;

  for (const row of decidedRows || []) {
    if (row.status === EXPENSE_STATUSES.APPROVED) {
      approvedThisMonth += 1;
      approvedAmountThisMonth += Number(row.amount || 0);
    } else if (row.status === EXPENSE_STATUSES.REJECTED) {
      rejectedThisMonth += 1;
    }
  }

  return {
    pendingCount,
    totalPendingAmount,
    approvedThisMonth,
    rejectedThisMonth,
    approvedAmountThisMonth: Number(approvedAmountThisMonth.toFixed(2)),
  };
}

module.exports = {
  listManagerExpenses,
  decideExpense,
  getManagerStats,
};
