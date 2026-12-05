const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const { EXPENSE_STATUSES, INSIGHTS_TIMEZONE, ROLES } = require('../utils/constants');
const { formatDateInTimeZone, shiftDateString } = require('../utils/date');
const { sanitizeSearchTerm } = require('../utils/sanitize');
const { EXPENSE_SELECT, enrichExpenses } = require('./expenseService');

function applyAdminExpenseFilters(query, filters) {
  let q = query;

  if (filters.status) {
    q = q.eq('status', filters.status);
  }

  const userId = filters.user || filters.user_id;
  if (userId) {
    q = q.eq('user_id', userId);
  }

  const managerId = filters.manager || filters.manager_id;
  if (managerId) {
    q = q.eq('manager_id', managerId);
  }

  const categoryId = filters.category || filters.category_id;
  if (categoryId) {
    q = q.eq('category_id', categoryId);
  }

  const fromDate = filters.from || filters.from_date;
  if (fromDate) {
    q = q.gte('expense_date', fromDate);
  }

  const toDate = filters.to || filters.to_date;
  if (toDate) {
    q = q.lte('expense_date', toDate);
  }

  if (filters.min_amount !== undefined) {
    q = q.gte('amount', filters.min_amount);
  }

  if (filters.max_amount !== undefined) {
    q = q.lte('amount', filters.max_amount);
  }

  if (filters.search) {
    const clean = sanitizeSearchTerm(filters.search);
    if (clean) {
      q = q.ilike('remarks', `%${clean}%`);
    }
  }

  return q;
}

async function listAdminExpenses(filters) {
  const supabase = getSupabase();
  const { page, limit } = filters;
  const offset = (page - 1) * limit;

  let query = supabase
    .from('expenses')
    .select(EXPENSE_SELECT, { count: 'exact' });

  query = applyAdminExpenseFilters(query, filters);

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

function escapeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function streamExpensesCsv(filters, res) {
  const supabase = getSupabase();

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="expenses-export.csv"');

  const headers = [
    'ID',
    'Expense Date',
    'Employee Name',
    'Employee Email',
    'Manager Name',
    'Manager Email',
    'Category',
    'Amount',
    'Status',
    'Remarks',
    'Review Remarks',
    'Reviewed At',
    'Created At',
  ];
  res.write(`${headers.map(escapeCsvCell).join(',')}\n`);

  const batchSize = 500;
  let offset = 0;

  while (true) {
    let query = supabase.from('expenses').select(EXPENSE_SELECT);
    query = applyAdminExpenseFilters(query, filters);

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Failed to export expenses');
    }

    if (!data || data.length === 0) {
      break;
    }

    const enriched = await enrichExpenses(supabase, data);
    for (const row of enriched) {
      const line = [
        row.id,
        row.expense_date,
        row.user?.name || '',
        row.user?.email || '',
        row.manager?.name || '',
        row.manager?.email || '',
        row.category?.name || '',
        row.amount,
        row.status,
        row.remarks,
        row.review_remarks || '',
        row.reviewed_at || '',
        row.created_at,
      ]
        .map(escapeCsvCell)
        .join(',');
      res.write(`${line}\n`);
    }

    if (data.length < batchSize) {
      break;
    }
    offset += batchSize;
  }

  res.end();
}

function roundMoney(value) {
  return Number(Number(value || 0).toFixed(2));
}

async function getInsightsViaQueryFallback(supabase) {
  const [{ data: expenses, error: expErr }, { data: categories, error: catErr }, { data: users, error: usrErr }] =
    await Promise.all([
      supabase
        .from('expenses')
        .select('user_id, category_id, amount, status, created_at'),
      supabase.from('categories').select('id, name'),
      supabase.from('users').select('id, name, email, role, is_active'),
    ]);

  if (expErr || catErr || usrErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to compute admin insights');
  }

  const todayDate = formatDateInTimeZone(new Date(), INSIGHTS_TIMEZONE);
  const last7Dates = Array.from({ length: 7 }, (_, i) =>
    shiftDateString(todayDate, -(6 - i))
  );
  const trendMap = Object.fromEntries(
    last7Dates.map((d) => [d, { date: d, count: 0, amount: 0 }])
  );

  let requestsToday = 0;
  let amountToday = 0;
  let totalAmount = 0;
  let totalApprovedAmount = 0;
  let pendingCount = 0;
  let pendingAmount = 0;

  const statusBreakdown = {
    [EXPENSE_STATUSES.PENDING]: { count: 0, amount: 0 },
    [EXPENSE_STATUSES.APPROVED]: { count: 0, amount: 0 },
    [EXPENSE_STATUSES.REJECTED]: { count: 0, amount: 0 },
    [EXPENSE_STATUSES.CANCELLED]: { count: 0, amount: 0 },
  };

  const catAgg = Object.fromEntries(
    (categories || []).map((c) => [
      c.id,
      { category_id: c.id, category_name: c.name, count: 0, amount: 0 },
    ])
  );

  const userMap = Object.fromEntries((users || []).map((u) => [u.id, u]));
  const spenderAgg = {};

  for (const exp of expenses || []) {
    const amt = Number(exp.amount || 0);
    const createdIstDate = formatDateInTimeZone(
      new Date(exp.created_at),
      INSIGHTS_TIMEZONE
    );

    if (statusBreakdown[exp.status]) {
      statusBreakdown[exp.status].count += 1;
      statusBreakdown[exp.status].amount += amt;
    }

    if (createdIstDate === todayDate) {
      requestsToday += 1;
      if (exp.status !== EXPENSE_STATUSES.CANCELLED) {
        amountToday += amt;
      }
    }

    if (exp.status !== EXPENSE_STATUSES.CANCELLED) {
      totalAmount += amt;

      if (catAgg[exp.category_id]) {
        catAgg[exp.category_id].count += 1;
        catAgg[exp.category_id].amount += amt;
      }

      if (trendMap[createdIstDate]) {
        trendMap[createdIstDate].count += 1;
        trendMap[createdIstDate].amount += amt;
      }

      if (!spenderAgg[exp.user_id]) {
        const u = userMap[exp.user_id];
        spenderAgg[exp.user_id] = {
          user_id: exp.user_id,
          name: u?.name || 'Unknown',
          email: u?.email || '',
          count: 0,
          amount: 0,
        };
      }
      spenderAgg[exp.user_id].count += 1;
      spenderAgg[exp.user_id].amount += amt;
    }

    if (exp.status === EXPENSE_STATUSES.APPROVED) {
      totalApprovedAmount += amt;
    }

    if (exp.status === EXPENSE_STATUSES.PENDING) {
      pendingCount += 1;
      pendingAmount += amt;
    }
  }

  for (const key of Object.keys(statusBreakdown)) {
    statusBreakdown[key].amount = roundMoney(statusBreakdown[key].amount);
  }

  const spendByCategory = Object.values(catAgg)
    .map((c) => ({ ...c, amount: roundMoney(c.amount) }))
    .sort((a, b) => b.amount - a.amount || a.category_name.localeCompare(b.category_name));

  const last7DaysTrend = last7Dates.map((d) => ({
    date: d,
    count: trendMap[d].count,
    amount: roundMoney(trendMap[d].amount),
  }));

  const topSpenders = Object.values(spenderAgg)
    .map((s) => ({ ...s, amount: roundMoney(s.amount) }))
    .sort((a, b) => b.amount - a.amount || b.count - a.count)
    .slice(0, 5);

  const usersByRole = {
    admin: 0,
    manager: 0,
    user: 0,
    total: (users || []).length,
    active: 0,
  };

  for (const u of users || []) {
    if (u.role === ROLES.ADMIN) usersByRole.admin += 1;
    if (u.role === ROLES.MANAGER) usersByRole.manager += 1;
    if (u.role === ROLES.USER) usersByRole.user += 1;
    if (u.is_active) usersByRole.active += 1;
  }

  return {
    timezone: INSIGHTS_TIMEZONE,
    todayDate,
    requestsToday,
    amountToday: roundMoney(amountToday),
    totalAmount: roundMoney(totalAmount),
    totalApprovedAmount: roundMoney(totalApprovedAmount),
    pendingCount,
    pendingAmount: roundMoney(pendingAmount),
    statusBreakdown,
    spendByCategory,
    last7DaysTrend,
    topSpenders,
    usersByRole,
  };
}

async function getAdminInsights() {
  const supabase = getSupabase();

  // Prefer SQL aggregation via Postgres RPC (defined in db/insights.sql)
  const { data, error } = await supabase.rpc('get_admin_insights');
  if (!error && data) {
    return data;
  }

  // Fallback if insights.sql RPC hasn't been executed in Supabase yet
  return getInsightsViaQueryFallback(supabase);
}

module.exports = {
  listAdminExpenses,
  streamExpensesCsv,
  getAdminInsights,
};
