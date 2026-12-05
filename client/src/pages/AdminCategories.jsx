import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/format';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Table from '../components/ui/Table';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Badge from '../components/ui/Badge';

export default function AdminCategories() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add / Rename Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);

  // Enable / Disable Confirm
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await adminApi.listCategories();
      setCategories(list);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load categories');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const openAddModal = () => {
    setEditingCat(null);
    setName('');
    setNameError('');
    setModalOpen(true);
  };

  const openRenameModal = (cat) => {
    setEditingCat(cat);
    setName(cat.name);
    setNameError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setNameError('Category name must be between 2 and 60 characters');
      return;
    }

    setSaving(true);
    setNameError('');
    try {
      if (editingCat) {
        await adminApi.updateCategory(editingCat.id, { name: trimmed });
        toast.success('Category renamed');
      } else {
        await adminApi.createCategory({ name: trimmed });
        toast.success('Category created');
      }
      setModalOpen(false);
      loadCategories();
    } catch (err) {
      setNameError(err.normalized?.message || 'Failed to save category');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      const nextActive = !toggleTarget.is_active;
      await adminApi.updateCategory(toggleTarget.id, { is_active: nextActive });
      toast.success(
        `Category "${toggleTarget.name}" ${nextActive ? 'enabled' : 'disabled'}`
      );
      setToggleTarget(null);
      loadCategories();
    } catch (err) {
      toast.error(err.normalized?.message || 'Failed to update category');
      setToggleTarget(null);
    } finally {
      setToggling(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Category Name',
      render: (row) => (
        <span className="font-medium text-slate-900">{row.name}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={row.is_active ? 'active' : 'inactive'}>
          {row.is_active ? 'Active' : 'Disabled'}
        </Badge>
      ),
    },
    {
      key: 'created_at',
      header: 'Created',
      render: (row) => formatDate(row.created_at),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => openRenameModal(row)}>
            <Pencil className="w-3.5 h-3.5" />
            Rename
          </Button>
          <Button
            variant={row.is_active ? 'danger' : 'secondary'}
            size="sm"
            onClick={() => setToggleTarget(row)}
          >
            {row.is_active ? 'Disable' : 'Enable'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Categories
          </h1>
          <p className="text-sm text-slate-500">
            Manage expense categories available to employees
          </p>
        </div>
        <Button onClick={openAddModal}>
          <Plus className="w-4 h-4" />
          Add Category
        </Button>
      </div>

      <Table
        columns={columns}
        data={categories}
        loading={loading}
        error={error}
        onRetry={loadCategories}
        emptyTitle="No categories yet"
        emptyDescription="Add your first expense category."
        renderMobileCard={(row) => (
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">{row.name}</span>
              <Badge tone={row.is_active ? 'active' : 'inactive'}>
                {row.is_active ? 'Active' : 'Disabled'}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => openRenameModal(row)}>
                Rename
              </Button>
              <Button
                variant={row.is_active ? 'danger' : 'secondary'}
                size="sm"
                onClick={() => setToggleTarget(row)}
              >
                {row.is_active ? 'Disable' : 'Enable'}
              </Button>
            </div>
          </div>
        )}
      />

      <Modal
        open={modalOpen}
        onClose={saving ? undefined : () => setModalOpen(false)}
        title={editingCat ? 'Rename Category' : 'Add Category'}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" form="category-form" loading={saving}>
              {editingCat ? 'Save Name' : 'Create Category'}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSave} className="space-y-3">
          <Input
            label="Category Name"
            placeholder="e.g., Travel"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={nameError}
            required
          />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggle}
        loading={toggling}
        variant={toggleTarget?.is_active ? 'danger' : 'success'}
        title={toggleTarget?.is_active ? 'Disable Category' : 'Enable Category'}
        message={
          toggleTarget?.is_active
            ? `Disable "${toggleTarget?.name}"? Existing expenses keep it, but employees won't be able to select it for new claims.`
            : `Enable "${toggleTarget?.name}" for new expense requests?`
        }
        confirmLabel={toggleTarget?.is_active ? 'Disable' : 'Enable'}
      />
    </div>
  );
}
