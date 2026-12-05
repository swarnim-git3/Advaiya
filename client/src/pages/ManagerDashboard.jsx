import { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
  ExternalLink,
  Check,
  X,
} from 'lucide-react';
import { categoriesApi, expensesApi, managerApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDateTime, formatINR } from '../utils/format';
import StatCard from '../components/ui/StatCard';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { StatusBadge } from '../components/ui/Badge';
import ExpenseFilterBar from '../components/ExpenseFilterBar';

const TABS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];

const INITIAL_FILTERS = {
  search: '',
  category_id: '',
  from_date: '',
  to_date: '',
  page: 1,
  limit: 10,
};

export default function ManagerDashboard() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('pending');
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [categories, setCategories] = useState([]);

  const [stats, setStats] = useState({
    pendingCount: 0,
    totalPendingAmount: 0,
    approvedThisMonth: 0,
    rejectedThisMonth: 0,
    approvedAmountThisMonth: 0,
  });

  const [expenses, setExpenses] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Review modal state
  const [reviewExpense, setReviewExpense] = useState(null);
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [remarksError, setRemarksError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [confirmDecision, setConfirmDecision] = useState(null); // 'approve' | 'reject' | null
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const [receiptLoading, setReceiptLoading] = useState(false);
  const [signedUrl, setSignedUrl] = useState('');

  const loadCategories = useCallback(async () => {
    try {
      const list = await categoriesApi.listActive();
      setCategories(list);
    } catch {
      // Optional dropdown
    }
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const data = await managerApi.getStats();
      setStats(data);
    } catch {
      // Non-blocking stat card refresh
    }
  }, []);

  const loadExpenses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        status: activeTab,
        page: filters.page,
        limit: filters.limit,
      };
      if (filters.category_id) params.category_id = filters.category_id;
      if (filters.from_date) params.from_date = filters.from_date;
      if (filters.to_date) params.to_date = filters.to_date;
      if (filters.search?.trim()) params.search = filters.search.trim();

      const res = await managerApi.listExpenses(params);
      setExpenses(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load assigned expenses');
    } finally {
      setLoading(false);
    }
  }, [activeTab, filters]);

  useEffect(() => {
    loadCategories();
    loadStats();
  }, [loadCategories, loadStats]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  const openReviewModal = (expense) => {
    setReviewExpense(expense);
    setDecisionRemarks('');
    setRemarksError('');
    setDecisionError('');
    setSignedUrl('');
    setConfirmDecision(null);
  };

  const handleOpenReceipt = async (expenseId) => {
    setReceiptLoading(true);
    try {
      const { signedUrl: url } = await expensesApi.getReceiptUrl(expenseId);
      setSignedUrl(url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(err.normalized?.message || 'Unable to load receipt');
    } finally {
      setReceiptLoading(false);
    }
  };

  const requestDecision = (action) => {
    setRemarksError('');
    setDecisionError('');
    const trimmed = decisionRemarks.trim();
    if (action === 'reject' && trimmed.length < 3) {
      setRemarksError('Remarks (at least 3 characters) are required to reject an expense');
      return;
    }
    setConfirmDecision(action);
  };

  const executeDecision = async () => {
    if (!reviewExpense || !confirmDecision) return;
    setSubmittingDecision(true);
    setDecisionError('');
    try {
      const trimmed = decisionRemarks.trim();
      const updated =
        confirmDecision === 'approve'
          ? await managerApi.approve(reviewExpense.id, trimmed)
          : await managerApi.reject(reviewExpense.id, trimmed);

      toast.success(
        confirmDecision === 'approve'
          ? 'Expense approved successfully'
          : 'Expense rejected'
      );

      // Update list in-place without full page reload
      if (activeTab === 'pending') {
        setExpenses((prev) => prev.filter((item) => item.id !== updated.id));
        setTotal((prev) => Math.max(0, prev - 1));
      } else {
        setExpenses((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
      }
      loadStats();
      setConfirmDecision(null);
      setReviewExpense(null);
    } catch (err) {
      const norm = err.normalized;
      if (norm?.fieldErrors?.remarks) {
        setRemarksError(norm.fieldErrors.remarks);
      }
      setDecisionError(norm?.message || 'Failed to record decision');
      setConfirmDecision(null);
    } finally {
      setSubmittingDecision(false);
    }
  };

  const columns = [
    {
      key: 'requester',
      header: 'Requester',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.user?.name || '—'}</p>
          <p className="text-xs text-slate-500">{row.user?.email || ''}</p>
        </div>
      ),
    },
    {
      key: 'expense_date',
      header: 'Date',
      render: (row) => (
        <span className="whitespace-nowrap">{formatDate(row.expense_date)}</span>
      ),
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
      key: 'remarks',
      header: 'Remarks',
      render: (row) => (
        <p className="max-w-xs text-slate-700 line-clamp-2">{row.remarks}</p>
      ),
    },
    {
      key: 'receipt',
      header: 'Receipt',
      render: (row) =>
        row.receipt_path ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenReceipt(row.id);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
          >
            <FileText className="w-3.5 h-3.5" />
            View
          </button>
        ) : (
          <span className="text-xs text-slate-400">None</span>
        ),
    },
    {
      key: 'actions',
      header: 'Action',
      render: (row) => (
        <Button
          variant={row.status === 'pending' ? 'primary' : 'secondary'}
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            openReviewModal(row);
          }}
        >
          {row.status === 'pending' ? 'Review' : 'Details'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Approvals Queue
        </h1>
        <p className="text-sm text-slate-500">
          Review and decide expense requests assigned to you
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          label="Pending Requests"
          value={stats.pendingCount}
          subtext={`Total ${formatINR(stats.totalPendingAmount)}`}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Approved This Month"
          value={stats.approvedThisMonth}
          subtext={`Amount ${formatINR(stats.approvedAmountThisMonth)}`}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard
          label="Rejected This Month"
          value={stats.rejectedThisMonth}
          icon={XCircle}
          accent="rose"
        />
      </div>

      {/* Status Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveTab(tab.key);
              setFilters((prev) => ({ ...prev, page: 1 }));
            }}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.key
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <ExpenseFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
        categories={categories}
        showStatus={false}
      />

      <Table
        columns={columns}
        data={expenses}
        loading={loading}
        error={error}
        onRetry={loadExpenses}
        onRowClick={openReviewModal}
        emptyTitle={`No ${activeTab} expenses`}
        emptyDescription={`You have no ${activeTab} expense requests matching the current filters.`}
        renderMobileCard={(row) => (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {row.user?.name || '—'}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDate(row.expense_date)} • {row.category?.name || '—'}
                </p>
              </div>
              <p className="text-sm font-bold text-slate-900">
                {formatINR(row.amount)}
              </p>
            </div>
            <p className="text-sm text-slate-700">{row.remarks}</p>
            <div className="flex items-center justify-between pt-1">
              <StatusBadge status={row.status} />
              <Button
                size="sm"
                variant={row.status === 'pending' ? 'primary' : 'secondary'}
                onClick={() => openReviewModal(row)}
              >
                {row.status === 'pending' ? 'Review' : 'Details'}
              </Button>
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

      {/* Review Modal */}
      <Modal
        open={Boolean(reviewExpense)}
        onClose={submittingDecision ? undefined : () => setReviewExpense(null)}
        title={
          reviewExpense?.status === 'pending'
            ? 'Review Expense Request'
            : 'Expense Decision Details'
        }
        subtitle={
          reviewExpense
            ? `Submitted ${formatDateTime(reviewExpense.created_at)}`
            : ''
        }
        size="lg"
        footer={
          reviewExpense?.status === 'pending' ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="secondary"
                onClick={() => setReviewExpense(null)}
                disabled={submittingDecision}
              >
                Close
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="danger"
                  onClick={() => requestDecision('reject')}
                  disabled={submittingDecision}
                >
                  <X className="w-4 h-4" />
                  Reject
                </Button>
                <Button
                  variant="success"
                  onClick={() => requestDecision('approve')}
                  disabled={submittingDecision}
                >
                  <Check className="w-4 h-4" />
                  Approve
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setReviewExpense(null)}>
              Close
            </Button>
          )
        }
      >
        {reviewExpense && (
          <div className="space-y-4">
            {decisionError && (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700"
              >
                {decisionError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-xl border border-slate-200 p-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Requester</p>
                <p className="font-medium text-slate-900">
                  {reviewExpense.user?.name || '—'}
                </p>
                <p className="text-xs text-slate-500">
                  {reviewExpense.user?.email || ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Amount</p>
                <p className="text-lg font-bold text-slate-900">
                  {formatINR(reviewExpense.amount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Expense Date</p>
                <p className="font-medium text-slate-800">
                  {formatDate(reviewExpense.expense_date)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Category</p>
                <p className="font-medium text-slate-800">
                  {reviewExpense.category?.name || '—'}
                </p>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Employee Remarks
              </p>
              <p className="text-sm text-slate-800 bg-white rounded-lg border border-slate-200 p-3 whitespace-pre-wrap">
                {reviewExpense.remarks}
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                Receipt
              </p>
              {reviewExpense.receipt_path ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={receiptLoading}
                    onClick={() => handleOpenReceipt(reviewExpense.id)}
                  >
                    <FileText className="w-4 h-4" />
                    Open Receipt
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                  {signedUrl && (
                    <a
                      href={signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-indigo-600 hover:underline"
                    >
                      Direct link
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">No receipt uploaded.</p>
              )}
            </div>

            {reviewExpense.status === 'pending' ? (
              <div>
                <label
                  htmlFor="manager-review-remarks"
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Review Remarks{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (Required for rejection, optional for approval)
                  </span>
                </label>
                <textarea
                  id="manager-review-remarks"
                  rows={3}
                  maxLength={500}
                  value={decisionRemarks}
                  onChange={(e) => {
                    setDecisionRemarks(e.target.value);
                    if (remarksError) setRemarksError('');
                  }}
                  placeholder="Add approval notes or a clear reason if rejecting..."
                  className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                    remarksError ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                {remarksError && (
                  <p className="mt-1 text-xs text-rose-600">{remarksError}</p>
                )}
              </div>
            ) : (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
                  Decision Notes
                </p>
                <div className="rounded-lg border border-slate-200 p-3 text-sm space-y-1">
                  <StatusBadge status={reviewExpense.status} />
                  <p className="text-slate-700 pt-1">
                    {reviewExpense.review_remarks || 'No remarks recorded.'}
                  </p>
                  {reviewExpense.reviewed_at && (
                    <p className="text-xs text-slate-500">
                      Decided on {formatDateTime(reviewExpense.reviewed_at)}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDecision)}
        onClose={() => setConfirmDecision(null)}
        onConfirm={executeDecision}
        loading={submittingDecision}
        variant={confirmDecision === 'approve' ? 'success' : 'danger'}
        title={
          confirmDecision === 'approve'
            ? 'Confirm Approval'
            : 'Confirm Rejection'
        }
        message={
          confirmDecision === 'approve'
            ? `Approve ${formatINR(reviewExpense?.amount)} expense from ${
                reviewExpense?.user?.name || 'employee'
              }? Decisions are final.`
            : `Reject ${formatINR(reviewExpense?.amount)} expense from ${
                reviewExpense?.user?.name || 'employee'
              }? Decisions are final.`
        }
        confirmLabel={
          confirmDecision === 'approve' ? 'Yes, Approve' : 'Yes, Reject'
        }
      />
    </div>
  );
}
