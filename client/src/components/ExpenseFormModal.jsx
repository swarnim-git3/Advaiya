import { useEffect, useState } from 'react';
import { Upload, FileText, X } from 'lucide-react';
import { expensesApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { getTodayIST } from '../utils/format';
import Modal from './ui/Modal';
import Input from './ui/Input';
import Select from './ui/Select';
import Button from './ui/Button';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

export default function ExpenseFormModal({
  open,
  onClose,
  categories = [],
  expense = null, // non-null when editing
  onSaved,
}) {
  const toast = useToast();
  const isEditing = Boolean(expense);

  const [expenseDate, setExpenseDate] = useState(getTodayIST());
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [remarks, setRemarks] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (expense) {
      setExpenseDate(expense.expense_date || getTodayIST());
      setAmount(expense.amount ? String(expense.amount) : '');
      setCategoryId(expense.category_id || '');
      setRemarks(expense.remarks || '');
    } else {
      setExpenseDate(getTodayIST());
      setAmount('');
      setCategoryId('');
      setRemarks('');
    }
    setReceiptFile(null);
    setPreviewUrl('');
    setErrors({});
    setFormError('');
  }, [open, expense]);

  useEffect(() => {
    if (open && !expense && !categoryId && categories.length > 0) {
      setCategoryId(categories[0].id);
    }
  }, [open, expense, categoryId, categories]);

  useEffect(() => {
    if (!receiptFile || !receiptFile.type.startsWith('image/')) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(receiptFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptFile]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        receipt: 'Only JPG, PNG, or PDF files are allowed',
      }));
      e.target.value = '';
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        receipt: 'Receipt file must be 5 MB or smaller',
      }));
      e.target.value = '';
      return;
    }

    setErrors((prev) => ({ ...prev, receipt: undefined }));
    setReceiptFile(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const today = getTodayIST();

    if (!expenseDate) {
      nextErrors.expense_date = 'Expense date is required';
    } else if (expenseDate > today) {
      nextErrors.expense_date = 'Expense date cannot be in the future';
    }

    const numAmt = Number(amount);
    if (!amount || !Number.isFinite(numAmt) || numAmt <= 0) {
      nextErrors.amount = 'Enter a valid amount greater than 0';
    } else if (!/^\d+(\.\d{1,2})?$/.test(String(amount).trim())) {
      nextErrors.amount = 'Amount can have at most 2 decimal places';
    }

    if (!categoryId) {
      nextErrors.category_id = 'Category is required';
    }

    const trimmedRemarks = remarks.trim();
    if (trimmedRemarks.length < 3 || trimmedRemarks.length > 500) {
      nextErrors.remarks = 'Remarks must be between 3 and 500 characters';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setFormError('');
    setSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('expense_date', expenseDate);
      formData.append('amount', String(amount).trim());
      formData.append('category_id', categoryId);
      formData.append('remarks', trimmedRemarks);
      if (receiptFile) {
        formData.append('receipt', receiptFile);
      }

      const saved = isEditing
        ? await expensesApi.update(expense.id, formData)
        : await expensesApi.create(formData);

      toast.success(
        isEditing ? 'Expense updated successfully' : 'Expense submitted for approval'
      );
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      const norm = err.normalized;
      if (norm?.fieldErrors && Object.keys(norm.fieldErrors).length > 0) {
        setErrors(norm.fieldErrors);
      }
      setFormError(norm?.message || 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={isEditing ? 'Edit Pending Expense' : 'New Expense Request'}
      subtitle={
        isEditing
          ? 'Update details or replace the receipt while the request is pending'
          : 'Submit an expense for your assigned manager to review'
      }
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="expense-form" loading={submitting}>
            {isEditing ? 'Save Changes' : 'Submit Expense'}
          </Button>
        </>
      }
    >
      <form id="expense-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Expense Date"
            type="date"
            max={getTodayIST()}
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            error={errors.expense_date}
            required
          />

          <Input
            label="Amount (₹)"
            type="number"
            step="0.01"
            min="0.01"
            max="1000000"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={errors.amount}
            required
          />
        </div>

        <Select
          label="Category"
          placeholder="Select category"
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
          error={errors.category_id}
          required
        />

        <div>
          <label
            htmlFor="expense-remarks"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Remarks <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="expense-remarks"
            rows={3}
            maxLength={500}
            placeholder="Describe the business purpose (e.g., Client visit cab fare)"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
              errors.remarks ? 'border-rose-400' : 'border-slate-300'
            }`}
            required
          />
          <div className="mt-1 flex items-center justify-between text-xs">
            <span className="text-rose-600">{errors.remarks || ''}</span>
            <span className="text-slate-400">{remarks.length}/500</span>
          </div>
        </div>

        <div>
          <label
            htmlFor="expense-receipt"
            className="block text-sm font-medium text-slate-700 mb-1"
          >
            Receipt (Optional — JPG, PNG, PDF up to 5 MB)
          </label>
          <label
            htmlFor="expense-receipt"
            className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 px-4 py-4 cursor-pointer transition-colors"
          >
            <Upload className="w-5 h-5 text-slate-400 mb-1" />
            <span className="text-xs font-medium text-slate-700">
              {receiptFile
                ? receiptFile.name
                : isEditing && expense?.receipt_path
                ? 'Click to replace existing receipt'
                : 'Click to choose a receipt file'}
            </span>
            <input
              id="expense-receipt"
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
          {errors.receipt && (
            <p className="mt-1 text-xs text-rose-600">{errors.receipt}</p>
          )}

          {receiptFile && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Receipt preview"
                    className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <FileText className="w-8 h-8 text-indigo-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-800 truncate">
                    {receiptFile.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {(receiptFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptFile(null)}
                aria-label="Remove selected file"
                className="p-1 text-slate-400 hover:text-rose-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
