import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FileText, Pencil, Ban, Clock } from 'lucide-react';
import { expensesApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { formatDate, formatDateTime, formatINR } from '../utils/format';
import Modal from './ui/Modal';
import Button from './ui/Button';
import ConfirmDialog from './ui/ConfirmDialog';
import { StatusBadge, RoleBadge } from './ui/Badge';
import { Skeleton } from './ui/Spinner';

export default function ExpenseDetailModal({
  expense,
  open,
  onClose,
  canUserMutate = false,
  onEdit,
  onCancelled,
}) {
  const toast = useToast();
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');

  const [receiptLoading, setReceiptLoading] = useState(false);
  const [signedUrl, setSignedUrl] = useState('');

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const loadHistory = useCallback(async (id) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const data = await expensesApi.getHistory(id);
      setHistory(data);
    } catch (err) {
      setHistoryError(err.normalized?.message || 'Failed to load audit timeline');
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && expense?.id) {
      setSignedUrl('');
      loadHistory(expense.id);
    }
  }, [open, expense?.id, loadHistory]);

  if (!expense) return null;

  const isPending = expense.status === 'pending';

  const handleFetchReceipt = async () => {
    setReceiptLoading(true);
    try {
      const { signedUrl: url } = await expensesApi.getReceiptUrl(expense.id);
      setSignedUrl(url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(err.normalized?.message || 'Unable to open receipt');
    } finally {
      setReceiptLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    setCancelling(true);
    try {
      const updated = await expensesApi.cancel(expense.id, 'Cancelled by requester');
      toast.success('Expense cancelled');
      setConfirmCancelOpen(false);
      onCancelled?.(updated);
      onClose?.();
    } catch (err) {
      toast.error(err.normalized?.message || 'Failed to cancel expense');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Expense Details"
        subtitle={`Submitted on ${formatDateTime(expense.created_at)}`}
        size="lg"
        footer={
          <div className="w-full flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {canUserMutate && isPending && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onClose?.();
                      onEdit?.(expense);
                    }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setConfirmCancelOpen(true)}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Cancel Expense
                  </Button>
                </>
              )}
            </div>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Core Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl border border-slate-200 p-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">Amount</p>
              <p className="text-lg font-bold text-slate-900">
                {formatINR(expense.amount)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Status</p>
              <div className="mt-1">
                <StatusBadge status={expense.status} />
              </div>
            </div>
            <div>
              <p className="text-xs text-slate-500">Expense Date</p>
              <p className="font-medium text-slate-800">
                {formatDate(expense.expense_date)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Category</p>
              <p className="font-medium text-slate-800">
                {expense.category?.name || '—'}
              </p>
            </div>
            {expense.user && (
              <div>
                <p className="text-xs text-slate-500">Requested By</p>
                <p className="font-medium text-slate-800">{expense.user.name}</p>
                <p className="text-xs text-slate-500">{expense.user.email}</p>
              </div>
            )}
            {expense.manager && (
              <div>
                <p className="text-xs text-slate-500">Approving Manager</p>
                <p className="font-medium text-slate-800">{expense.manager.name}</p>
                <p className="text-xs text-slate-500">{expense.manager.email}</p>
              </div>
            )}
          </div>

          {/* Remarks */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
              Requester Remarks
            </h3>
            <p className="text-sm text-slate-800 bg-white rounded-lg border border-slate-200 p-3 whitespace-pre-wrap">
              {expense.remarks}
            </p>
          </div>

          {/* Review Remarks if decided */}
          {(expense.review_remarks || expense.reviewed_at) && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Manager Decision
              </h3>
              <div className="text-sm bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                <p className="text-slate-800">
                  {expense.review_remarks || 'No remarks provided'}
                </p>
                {expense.reviewed_at && (
                  <p className="text-xs text-slate-500">
                    Reviewed on {formatDateTime(expense.reviewed_at)}
                    {expense.reviewer?.name ? ` by ${expense.reviewer.name}` : ''}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Receipt */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
              Receipt
            </h3>
            {expense.receipt_path ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  loading={receiptLoading}
                  onClick={handleFetchReceipt}
                >
                  <FileText className="w-4 h-4" />
                  View Receipt (60s Signed URL)
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
                {signedUrl && (
                  <a
                    href={signedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-indigo-600 hover:underline font-medium"
                  >
                    Open link directly
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No receipt uploaded.</p>
            )}
          </div>

          {/* Audit Timeline */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Audit Timeline
              </h3>
            </div>

            {historyLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : historyError ? (
              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg p-3 flex items-center justify-between">
                <span>{historyError}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => loadHistory(expense.id)}
                >
                  Retry
                </Button>
              </div>
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-500">No audit entries recorded.</p>
            ) : (
              <ol className="space-y-2.5 border-l-2 border-slate-200 ml-2 pl-4">
                {history.map((entry) => (
                  <li key={entry.id} className="relative text-xs">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 absolute -left-[21px] top-1 ring-4 ring-white" />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 capitalize">
                        {entry.action}
                      </span>
                      {entry.actor && (
                        <>
                          <span className="text-slate-600">by {entry.actor.name}</span>
                          <RoleBadge role={entry.actor.role} />
                        </>
                      )}
                      <span className="text-slate-400">
                        • {formatDateTime(entry.created_at)}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-0.5 text-slate-600">{entry.note}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onConfirm={handleConfirmCancel}
        loading={cancelling}
        title="Cancel Expense Request"
        message={`Are you sure you want to cancel this ${formatINR(
          expense.amount
        )} expense? Cancelled expenses cannot be reopened.`}
        confirmLabel="Yes, Cancel Expense"
      />
    </>
  );
}
