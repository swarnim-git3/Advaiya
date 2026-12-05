import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { formatDate, formatINR } from '../utils/format';
import Button from '../components/ui/Button';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import { StatusBadge } from '../components/ui/Badge';
import ExpenseFilterBar from '../components/ExpenseFilterBar';
import ExpenseDetailModal from '../components/ExpenseDetailModal';

const INITIAL_FILTERS = {
  search: '',
  status: '',
  user_id: '',
  manager_id: '',
  category_id: '',
  from_date: '',
  to_date: '',
  min_amount: '',
  max_amount: '',
  page: 1,
  limit: 15,
};

export default function AdminExpenses() {
  const toast = useToast();
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [categories, setCategories] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [managers, setManagers] = useState([]);

  const [expenses, setExpenses] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [detailExpense, setDetailExpense] = useState(null);

  const loadReferenceData = useCallback(async () => {
    try {
      const [cats, empRes, mgrRes] = await Promise.all([
        adminApi.listCategories(),
        adminApi.listUsers({ role: 'user', page: 1, limit: 100 }),
        adminApi.listUsers({ role: 'manager', page: 1, limit: 100 }),
      ]);
      setCategories(cats);
      setEmployees(empRes.data || []);
      setManagers(mgrRes.data || []);
    } catch {
      // Non-blocking dropdown metadata
    }
  }, []);

  const buildFilterParams = useCallback((includePagination = true) => {
    const params = {};
    if (includePagination) {
      params.page = filters.page;
      params.limit = filters.limit;
    }
    if (filters.status) params.status = filters.status;
    if (filters.user_id) params.user_id = filters.user_id;
    if (filters.manager_id) params.manager_id = filters.manager_id;
    if (filters.category_id) params.category_id = filters.category_id;
    if (filters.from_date) params.from_date = filters.from_date;
    if (filters.to_date) params.to_date = filters.to_date;
    if (filters.min_amount !== '') params.min_amount = filters.min_amount;
    if (filters.max_amount !== '') params.max_amount = filters.max_amount;
    if (filters.search?.trim()) params.search = filters.search.trim();
    return params;
  }, [filters]);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApi.listExpenses(buildFilterParams(true));
      setExpenses(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams]);

  useEffect(() => {
    loadReferenceData();
  }, [loadReferenceData]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const response = await adminApi.exportExpensesCsv(buildFilterParams(false));
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'expenses-export.csv');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success('CSV export downloaded');
    } catch (err) {
      toast.error(err.normalized?.message || 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      key: 'expense_date',
      header: 'Date',
      render: (row) => (
        <span className="whitespace-nowrap">{formatDate(row.expense_date)}</span>
      ),
    },
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.user?.name || '—'}</p>
          <p className="text-xs text-slate-500">{row.user?.email || ''}</p>
        </div>
      ),
    },
    {
      key: 'manager',
      header: 'Manager',
      render: (row) => row.manager?.name || '—',
    },
    {
      key: 'category',
      header: 'Category',
      render: (row) => row.category?.name || '—',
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
      key: 'remarks',
      header: 'Remarks',
      render: (row) => (
        <div className="max-w-xs">
          <p className="text-slate-700 line-clamp-2">{row.remarks}</p>
          {row.receipt_path && (
            <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 mt-0.5">
              <FileText className="w-3 h-3" /> Receipt
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Details',
      render: (row) => (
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
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            All Expenses
          </h1>
          <p className="text-sm text-slate-500">
            Organization-wide expense ledger (read-only) with CSV export
          </p>
        </div>
        <Button onClick={handleExportCsv} loading={exporting}>
          <Download className="w-4 h-4" />
          Export CSV
        </Button>
      </div>

      <ExpenseFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
        categories={categories}
        users={employees}
        managers={managers}
        showUsers
        showManagers
        showAmountRange
      />

      <Table
        columns={columns}
        data={expenses}
        loading={loading}
        error={error}
        onRetry={loadExpenses}
        onRowClick={(row) => setDetailExpense(row)}
        emptyTitle="No matching expenses"
        emptyDescription="Try broadening your filters or resetting them."
        renderMobileCard={(row) => (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-900">{row.user?.name || '—'}</p>
                <p className="text-xs text-slate-500">
                  {formatDate(row.expense_date)} • {row.category?.name || '—'}
                </p>
              </div>
              <StatusBadge status={row.status} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">
                {formatINR(row.amount)}
              </span>
              <span className="text-xs text-slate-500">
                Mgr: {row.manager?.name || '—'}
              </span>
            </div>
            <p className="text-sm text-slate-700">{row.remarks}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDetailExpense(row)}
            >
              View Details
            </Button>
          </div>
        )}
      />

      <Pagination
        page={filters.page}
        limit={filters.limit}
        total={total}
        onPageChange={(page) => setFilters((prev) => ({ ...prev, page }))}
      />

      <ExpenseDetailModal
        open={Boolean(detailExpense)}
        expense={detailExpense}
        onClose={() => setDetailExpense(null)}
        canUserMutate={false}
      />
    </div>
  );
}
