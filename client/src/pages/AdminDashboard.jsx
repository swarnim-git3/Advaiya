import { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  CalendarClock,
  IndianRupee,
  Clock,
  CheckCircle2,
  TrendingUp,
  RefreshCw,
} from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { formatDate, formatINR } from '../utils/format';
import StatCard from '../components/ui/StatCard';
import Button from '../components/ui/Button';
import ErrorState from '../components/ui/ErrorState';
import { Skeleton } from '../components/ui/Spinner';

const STATUS_COLORS = {
  pending: '#f59e0b',
  approved: '#10b981',
  rejected: '#f43f5e',
  cancelled: '#94a3b8',
};

export default function AdminDashboard() {
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadInsights = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await adminApi.getInsights();
      setInsights(data);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load admin insights');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInsights();
  }, [loadInsights]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={loadInsights} />;
  }

  const trendData = (insights?.last7DaysTrend || []).map((item) => ({
    ...item,
    shortDate: formatDate(item.date).replace(/\s\d{4}$/, ''),
  }));

  const categoryData = (insights?.spendByCategory || []).filter(
    (c) => Number(c.amount) > 0 || Number(c.count) > 0
  );

  const statusData = Object.entries(insights?.statusBreakdown || {})
    .map(([status, stats]) => ({
      name: status.charAt(0).toUpperCase() + status.slice(1),
      status,
      value: Number(stats?.count || 0),
      amount: Number(stats?.amount || 0),
    }))
    .filter((s) => s.value > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Admin Insights
          </h1>
          <p className="text-sm text-slate-500">
            Organization-wide spend metrics ({insights?.timezone || 'Asia/Kolkata'})
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={loadInsights}>
          <RefreshCw className="w-4 h-4" />
          Refresh
        </Button>
      </div>

      {/* 5 KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Requests Today"
          value={insights?.requestsToday ?? 0}
          subtext={insights?.todayDate ? formatDate(insights.todayDate) : 'Today'}
          icon={CalendarClock}
          accent="indigo"
        />
        <StatCard
          label="Amount Today"
          value={formatINR(insights?.amountToday)}
          subtext="Non-cancelled today"
          icon={TrendingUp}
          accent="indigo"
        />
        <StatCard
          label="Pending Requests"
          value={insights?.pendingCount ?? 0}
          subtext={formatINR(insights?.pendingAmount)}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Total Amount"
          value={formatINR(insights?.totalAmount)}
          subtext="All non-cancelled"
          icon={IndianRupee}
          accent="slate"
        />
        <StatCard
          label="Approved Amount"
          value={formatINR(insights?.totalApprovedAmount)}
          subtext={`${insights?.statusBreakdown?.approved?.count || 0} approved`}
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 7-Day Trend */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            7-Day Expense Trend (₹)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="trendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="shortDate" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value, name) =>
                    name === 'amount' ? [formatINR(value), 'Amount'] : [value, 'Requests']
                  }
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="url(#trendGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Spend by Category */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Spend by Category (₹)
          </h2>
          {categoryData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              No category spend recorded yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="category_name"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                  />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip formatter={(val) => [formatINR(val), 'Spend']} />
                  <Bar dataKey="amount" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row 2: Status Breakdown + Top Spenders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">
            Status Breakdown (by Request Count)
          </h2>
          {statusData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-400">
              No expenses submitted yet.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {statusData.map((entry) => (
                      <Cell
                        key={entry.status}
                        fill={STATUS_COLORS[entry.status] || '#64748b'}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name, props) => [
                      `${value} (${formatINR(props.payload.amount)})`,
                      name,
                    ]}
                  />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Top Spenders & User Role Summary */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-3">
              Top Spenders (Top 5)
            </h2>
            {(insights?.topSpenders || []).length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center">
                No spend data available yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {insights.topSpenders.map((spender, index) => (
                  <li
                    key={spender.user_id}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {spender.name}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {spender.email} • {spender.count} request(s)
                        </p>
                      </div>
                    </div>
                    <span className="font-semibold text-slate-900 shrink-0">
                      {formatINR(spender.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {insights?.usersByRole && (
            <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-3 text-xs text-slate-600">
              <span>
                Users: <strong className="text-slate-900">{insights.usersByRole.total}</strong> total
              </span>
              <span>•</span>
              <span>
                Active: <strong className="text-emerald-700">{insights.usersByRole.active}</strong>
              </span>
              <span>•</span>
              <span>Admins: {insights.usersByRole.admin}</span>
              <span>Managers: {insights.usersByRole.manager}</span>
              <span>Employees: {insights.usersByRole.user}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
