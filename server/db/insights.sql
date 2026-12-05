-- Expense Management System — Admin Insights SQL Aggregation (Asia/Kolkata)
-- Optional performance enhancement: run this script in the Supabase SQL Editor
-- to enable server-side SQL aggregation via supabase.rpc('get_admin_insights').
-- Timezone invariant: All "today" and 7-day trend boundaries use 'Asia/Kolkata'.

CREATE OR REPLACE FUNCTION get_admin_insights()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  tz text := 'Asia/Kolkata';
  today_ist date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  start_7d_ist date := ((now() AT TIME ZONE 'Asia/Kolkata')::date - INTERVAL '6 days')::date;
  result jsonb;
BEGIN
  WITH base AS (
    SELECT
      e.id,
      e.user_id,
      e.category_id,
      e.amount,
      e.status,
      (e.created_at AT TIME ZONE tz)::date AS created_ist_date
    FROM expenses e
  ),
  kpis AS (
    SELECT
      COUNT(*) FILTER (WHERE created_ist_date = today_ist) AS requests_today,
      COALESCE(SUM(amount) FILTER (WHERE created_ist_date = today_ist AND status <> 'cancelled'), 0)::numeric(12,2) AS amount_today,
      COALESCE(SUM(amount) FILTER (WHERE status <> 'cancelled'), 0)::numeric(12,2) AS total_amount,
      COALESCE(SUM(amount) FILTER (WHERE status = 'approved'), 0)::numeric(12,2) AS total_approved_amount,
      COUNT(*) FILTER (WHERE status = 'pending') AS pending_count,
      COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0)::numeric(12,2) AS pending_amount
    FROM base
  ),
  status_agg AS (
    SELECT
      s.status::text AS status,
      COALESCE(COUNT(b.id), 0) AS count,
      COALESCE(SUM(b.amount), 0)::numeric(12,2) AS amount
    FROM unnest(ARRAY['pending','approved','rejected','cancelled']::expense_status[]) AS s(status)
    LEFT JOIN base b ON b.status = s.status
    GROUP BY s.status
  ),
  cat_agg AS (
    SELECT
      c.id AS category_id,
      c.name AS category_name,
      COUNT(b.id) AS count,
      COALESCE(SUM(b.amount), 0)::numeric(12,2) AS amount
    FROM categories c
    LEFT JOIN base b ON b.category_id = c.id AND b.status <> 'cancelled'
    GROUP BY c.id, c.name
    ORDER BY amount DESC, c.name ASC
  ),
  days_series AS (
    SELECT generate_series(start_7d_ist, today_ist, INTERVAL '1 day')::date AS d
  ),
  trend_agg AS (
    SELECT
      to_char(ds.d, 'YYYY-MM-DD') AS date,
      COUNT(b.id) AS count,
      COALESCE(SUM(b.amount), 0)::numeric(12,2) AS amount
    FROM days_series ds
    LEFT JOIN base b ON b.created_ist_date = ds.d AND b.status <> 'cancelled'
    GROUP BY ds.d
    ORDER BY ds.d ASC
  ),
  spenders_agg AS (
    SELECT
      u.id AS user_id,
      u.name,
      u.email,
      COUNT(b.id) AS count,
      COALESCE(SUM(b.amount), 0)::numeric(12,2) AS amount
    FROM base b
    JOIN users u ON u.id = b.user_id
    WHERE b.status <> 'cancelled'
    GROUP BY u.id, u.name, u.email
    ORDER BY amount DESC, count DESC
    LIMIT 5
  ),
  role_counts AS (
    SELECT
      COUNT(*) FILTER (WHERE role = 'admin') AS admin_count,
      COUNT(*) FILTER (WHERE role = 'manager') AS manager_count,
      COUNT(*) FILTER (WHERE role = 'user') AS user_count,
      COUNT(*) AS total_users,
      COUNT(*) FILTER (WHERE is_active = true) AS active_users
    FROM users
  )
  SELECT jsonb_build_object(
    'timezone', tz,
    'todayDate', to_char(today_ist, 'YYYY-MM-DD'),
    'requestsToday', kpis.requests_today,
    'amountToday', kpis.amount_today::float8,
    'totalAmount', kpis.total_amount::float8,
    'totalApprovedAmount', kpis.total_approved_amount::float8,
    'pendingCount', kpis.pending_count,
    'pendingAmount', kpis.pending_amount::float8,
    'statusBreakdown', (
      SELECT jsonb_object_agg(
        status,
        jsonb_build_object('count', count, 'amount', amount::float8)
      )
      FROM status_agg
    ),
    'spendByCategory', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'category_id', category_id,
          'category_name', category_name,
          'count', count,
          'amount', amount::float8
        )
      )
      FROM cat_agg
    ), '[]'::jsonb),
    'last7DaysTrend', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'date', date,
          'count', count,
          'amount', amount::float8
        )
      )
      FROM trend_agg
    ), '[]'::jsonb),
    'topSpenders', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'user_id', user_id,
          'name', name,
          'email', email,
          'count', count,
          'amount', amount::float8
        )
      )
      FROM spenders_agg
    ), '[]'::jsonb),
    'usersByRole', jsonb_build_object(
      'admin', role_counts.admin_count,
      'manager', role_counts.manager_count,
      'user', role_counts.user_count,
      'total', role_counts.total_users,
      'active', role_counts.active_users
    )
  ) INTO result
  FROM kpis, role_counts;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION get_admin_insights() TO service_role;
