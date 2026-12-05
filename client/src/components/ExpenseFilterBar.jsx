import { Search, RotateCcw } from 'lucide-react';
import Input from './ui/Input';
import Select from './ui/Select';
import Button from './ui/Button';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function ExpenseFilterBar({
  filters,
  onChange,
  onReset,
  categories = [],
  users = [],
  managers = [],
  showStatus = true,
  showUsers = false,
  showManagers = false,
  showAmountRange = false,
  showSearch = true,
  extraActions = null,
}) {
  const handleField = (key, value) => {
    onChange({ ...filters, [key]: value, page: 1 });
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {showSearch && (
          <div className="relative">
            <label htmlFor="filter-search" className="block text-xs font-medium text-slate-600 mb-1">
              Search Remarks
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                id="filter-search"
                type="text"
                value={filters.search || ''}
                onChange={(e) => handleField('search', e.target.value)}
                placeholder="Search remarks..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        )}

        {showStatus && (
          <Select
            label="Status"
            placeholder="All statuses"
            value={filters.status || ''}
            onChange={(e) => handleField('status', e.target.value)}
            options={STATUS_OPTIONS}
          />
        )}

        <Select
          label="Category"
          placeholder="All categories"
          value={filters.category_id || ''}
          onChange={(e) => handleField('category_id', e.target.value)}
          options={categories.map((c) => ({ value: c.id, label: c.name }))}
        />

        {showUsers && (
          <Select
            label="Employee"
            placeholder="All employees"
            value={filters.user_id || ''}
            onChange={(e) => handleField('user_id', e.target.value)}
            options={users.map((u) => ({ value: u.id, label: u.name }))}
          />
        )}

        {showManagers && (
          <Select
            label="Manager"
            placeholder="All managers"
            value={filters.manager_id || ''}
            onChange={(e) => handleField('manager_id', e.target.value)}
            options={managers.map((m) => ({ value: m.id, label: m.name }))}
          />
        )}

        <Input
          label="From Date"
          type="date"
          value={filters.from_date || ''}
          onChange={(e) => handleField('from_date', e.target.value)}
        />

        <Input
          label="To Date"
          type="date"
          value={filters.to_date || ''}
          onChange={(e) => handleField('to_date', e.target.value)}
        />

        {showAmountRange && (
          <>
            <Input
              label="Min Amount (₹)"
              type="number"
              min="0"
              step="0.01"
              placeholder="0.00"
              value={filters.min_amount || ''}
              onChange={(e) => handleField('min_amount', e.target.value)}
            />
            <Input
              label="Max Amount (₹)"
              type="number"
              min="0"
              step="0.01"
              placeholder="1000000"
              value={filters.max_amount || ''}
              onChange={(e) => handleField('max_amount', e.target.value)}
            />
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <Button variant="ghost" size="sm" onClick={onReset}>
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Filters
        </Button>
        {extraActions && <div className="flex items-center gap-2">{extraActions}</div>}
      </div>
    </div>
  );
}
