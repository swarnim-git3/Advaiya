import { useCallback, useEffect, useState } from 'react';
import { Plus, Eye, Pencil, Clock, CheckCircle2, FileText } from 'lucide-react';
import { categoriesApi, expensesApi } from '../api/endpoints';
import { formatDate, formatINR, getMonthStartIST } from '../utils/format';
import Button from '../components/ui/Button';
import StatCard from '../components/ui/StatCard';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import { StatusBadge } from '../components/ui/Badge';
import ExpenseFilterBar from '../components/ExpenseFilterBar';
import ExpenseFormModal from '../components/ExpenseFormModal';
import ExpenseDetailModal from '../components/ExpenseDetailModal';

const INITIAL_FILTERS = {
  search: '',
  status: '',
  category_id: '',
  from_date: '',
  to_date: '',
  page: 1,
  limit: 10,
};

export default function UserExpenses() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [categories, setCategories] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [summary, setSummary] = useState({
    pendingTotal: 0,
    pendingCount: 0,
    approvedMonthTotal: 0,
    approvedMonthCount: 0,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [detailExpense, setDetailExpense] = useState(null);

  const loadCategories = useCallback(async () => {
    try {
      const list = await categoriesApi.listActive();
      setCategories(list);
    } catch {
      // Categories dropdown falls back cleanly; main table error handles network issues
    }
  }, []);

  const loadSummary = useCallback(async () => {
    try {
      const monthStart = getMonthStartIST();
      const [pendRes, appRes] = await Promise.all([
        expensesApi.listOwn({ status: 'pending', page: 1, limit: 100 }),
        expensesApi.listOwn({
          status: 'approved',
          from_date: monthStart,
          page: 1,
          limit: 100,
        }),
      ]);

      const pendingTotal = (pendRes.data || []).reduce(
        (sum, e) => sum + Number(e.amount || 0),
        0
      );
      const approvedMonthTotal = (appRes.data || []).reduce(
        (sum, e) => sum + Number(e.amount || 0),
        0
      );

      setSummary({
        pendingTotal,
        pendingCount: pendRes.total || 0,
        approvedMonthTotal,
        approvedMonthCount: appRes.total || 0,
      });
    } catch {
      // Non-blocking summary strip
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: filters.page, limit: filters.limit };
      if (filters.status) params.status = filters.status;
      if (filters.category_id) params.category_id = filters.category_id;
      if (filters.from_date) params.from_date = filters.from_date;
      if (filters.to_date) params.to_date = filters.to_date;
      if (filters.search?.trim()) params.search = filters.search.trim();

      const res = await expensesApi.listOwn(params);
      setExpenses(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadCategories();
    loadSummary();
  }, [loadCategories, loadSummary]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const refreshAll = () => {
    loadExpenses();
    loadSummary();
  };

  const columns = [
    {
      key: 'expense_date',
      header: 'Date',
      render: (row) => (
        <span className="whitespace-nowrap font-medium text-slate-900">
          {formatDate(row.expense_date)}
        </span>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => row.category?.name || '—',
    },
    {
      key: 'remarks',
      header: 'Remarks',
      render: (row) => (
        <div className="max-w-xs">
          <p className="text-slate-800 line-clamp-2">{row.remarks}</p>
          {row.receipt_path && (
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 mt-0.5">
              <FileText className="w-3 h-3" /> Receipt attached
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (row) => (
        <span className="font-semibold text-slate-900 whitespace-nowrap">
          {formatINR(row.amount)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'review_remarks',
      header: 'Manager Remarks',
      render: (row) => (
        <span className="text-xs text-slate-600 line-clamp-2 max-w-[200px] block">
          {row.review_remarks || '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap">
          <Button
            variant="ghost"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setDetailExpense(row);
            }}
          >
            <Eye className="w-3.5 h-3.5" />
            View
          </Button>
          {row.status === 'pending' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                setEditingExpense(row);
                setFormOpen(true);
              }}
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            My Expenses
          </h1>
          <p className="text-sm text-slate-500">
            Submit expense claims and track approval progress
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingExpense(null);
            setFormOpen(true);
          }}
        >
          <Plus className="w-4 h-4" />
          New Expense
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard
          label="Pending Total"
          value={formatINR(summary.pendingTotal)}
          subtext={`${summary.pendingCount} pending request(s)`}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Approved This Month"
          value={formatINR(summary.approvedMonthTotal)}
          subtext={`${summary.approvedMonthCount} approved request(s)`}
          icon={CheckCircle2}
          accent="emerald"
        />
      </div>

      <ExpenseFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
        categories={categories}
      />

      <Table
        columns={columns}
        data={expenses}
        loading={loading}
        error={error}
        onRetry={loadExpenses}
        onRowClick={(row) => setDetailExpense(row)}
        emptyTitle="No expenses found"
        emptyDescription="Submit your first expense or adjust your active filters."
        emptyAction={
          <Button
            size="sm"
            onClick={() => {
              setEditingExpense(null);
              setFormOpen(true);
            }}
          >
            <Plus className="w-4 h-4" />
            New Expense
          </Button>
        }
        renderMobileCard={(row) => (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {formatINR(row.amount)}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDate(row.expense_date)} • {row.category?.name || '—'}
                </p>
              </div>
              <StatusBadge status={row.status} />
            </div>
            <p className="text-sm text-slate-700">{row.remarks}</p>
            {row.review_remarks && (
              <p className="text-xs text-slate-500 bg-slate-50 rounded p-2">
                Manager: {row.review_remarks}
              </p>
            )}
            <div className="flex items-center gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDetailExpense(row)}
              >
                View Details
              </Button>
              {row.status === 'pending' && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditingExpense(row);
                    setFormOpen(true);
                  }}
                >
                  Edit
                </Button>
              )}
            </div>
          </div>
        )}
      />

      <Pagination
        page={filters.page}
        limit={filters.limit}
        total={total}
        onPageChange={(page) => setFilters((prev) => ({ ...prev, page }))}
      />

      <ExpenseFormModal
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingExpense(null);
        }}
        categories={categories}
        expense={editingExpense}
        onSaved={refreshAll}
      />

      <ExpenseDetailModal
        open={Boolean(detailExpense)}
        expense={detailExpense}
        onClose={() => setDetailExpense(null)}
        canUserMutate
        onEdit={(exp) => {
          setEditingExpense(exp);
          setFormOpen(true);
        }}
        onCancelled={refreshAll}
      />
    </div>
  );
}
