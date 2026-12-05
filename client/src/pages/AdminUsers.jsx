import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Pencil, KeyRound, Copy, Check } from 'lucide-react';
import { adminApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Badge, { RoleBadge } from '../components/ui/Badge';

const ROLE_OPTIONS = [
  { value: 'user', label: 'User (Employee)' },
  { value: 'manager', label: 'Manager' },
  { value: 'admin', label: 'Admin' },
];

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const limit = 10;

  const [users, setUsers] = useState([]);
  const [managers, setManagers] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [formState, setFormState] = useState({
    name: '',
    email: '',
    role: 'user',
    manager_id: '',
    password: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // One-time temporary password display
  const [tempPasswordInfo, setTempPasswordInfo] = useState(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  // Activate / Deactivate Confirm
  const [toggleTarget, setToggleTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  // Password Reset Modal
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadActiveManagers = useCallback(async () => {
    try {
      const res = await adminApi.listUsers({
        role: 'manager',
        is_active: 'true',
        page: 1,
        limit: 100,
      });
      setManagers(res.data || []);
    } catch {
      // Optional dropdown refresh
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit };
      if (roleFilter) params.role = roleFilter;
      if (search.trim()) params.search = search.trim();
      const res = await adminApi.listUsers(params);
      setUsers(res.data || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err.normalized?.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [page, roleFilter, search]);

  useEffect(() => {
    loadActiveManagers();
  }, [loadActiveManagers]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormState({
      name: '',
      email: '',
      role: 'user',
      manager_id: managers[0]?.id || '',
      password: '',
    });
    setFieldErrors({});
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (u) => {
    setEditingUser(u);
    setFormState({
      name: u.name || '',
      email: u.email || '',
      role: u.role || 'user',
      manager_id: u.manager_id || '',
      password: '',
    });
    setFieldErrors({});
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveUser = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (formState.name.trim().length < 2) {
      nextErrors.name = 'Name must be at least 2 characters';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formState.email.trim())) {
      nextErrors.email = 'Valid email is required';
    }
    if (formState.role === 'user' && !formState.manager_id) {
      nextErrors.manager_id = 'Manager is required for standard users';
    }
    if (formState.password && formState.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setFormError('');
    setSaving(true);

    try {
      if (editingUser) {
        const payload = {
          name: formState.name.trim(),
          email: formState.email.trim(),
          role: formState.role,
          manager_id: formState.role === 'user' ? formState.manager_id : null,
        };
        if (formState.password) payload.password = formState.password;

        await adminApi.updateUser(editingUser.id, payload);
        toast.success('User updated successfully');
        setModalOpen(false);
      } else {
        const payload = {
          name: formState.name.trim(),
          email: formState.email.trim(),
          role: formState.role,
          manager_id: formState.role === 'user' ? formState.manager_id : null,
        };
        if (formState.password) payload.password = formState.password;

        const res = await adminApi.createUser(payload);
        toast.success('User created successfully');
        setModalOpen(false);
        if (res.temporaryPassword) {
          setCopiedTemp(false);
          setTempPasswordInfo({
            email: res.user.email,
            password: res.temporaryPassword,
          });
        }
      }

      loadUsers();
      loadActiveManagers();
    } catch (err) {
      const norm = err.normalized;
      if (norm?.fieldErrors && Object.keys(norm.fieldErrors).length > 0) {
        setFieldErrors(norm.fieldErrors);
      }
      setFormError(norm?.message || 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggleActive = async () => {
    if (!toggleTarget) return;
    setToggling(true);
    try {
      const nextActive = !toggleTarget.is_active;
      await adminApi.updateUser(toggleTarget.id, { is_active: nextActive });
      toast.success(
        `${toggleTarget.name} ${nextActive ? 'activated' : 'deactivated'}`
      );
      setToggleTarget(null);
      loadUsers();
      loadActiveManagers();
    } catch (err) {
      toast.error(err.normalized?.message || 'Failed to update user status');
      setToggleTarget(null);
    } finally {
      setToggling(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetPassword || resetPassword.length < 8) {
      setResetError('Password must be at least 8 characters');
      return;
    }

    setResetting(true);
    setResetError('');
    try {
      await adminApi.updateUser(resetTarget.id, { password: resetPassword });
      toast.success(`Password reset for ${resetTarget.name}`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setResetError(err.normalized?.message || 'Failed to reset password');
    } finally {
      setResetting(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'User',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <RoleBadge role={row.role} />,
    },
    {
      key: 'manager',
      header: 'Assigned Manager',
      render: (row) =>
        row.role === 'user' ? row.manager?.name || '—' : 'N/A',
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge tone={row.is_active ? 'active' : 'inactive'}>
          {row.is_active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const isSelf = row.id === currentUser?.id;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => openEditModal(row)}>
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setResetTarget(row);
                setResetPassword('');
                setResetError('');
              }}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Reset PW
            </Button>
            {!isSelf && (
              <Button
                variant={row.is_active ? 'danger' : 'secondary'}
                size="sm"
                onClick={() => setToggleTarget(row)}
              >
                {row.is_active ? 'Deactivate' : 'Activate'}
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Users</h1>
          <p className="text-sm text-slate-500">
            Create accounts, assign managers, and manage active status
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="w-4 h-4" />
          Create User
        </Button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label htmlFor="user-search" className="block text-xs font-medium text-slate-600 mb-1">
            Search Name or Email
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              id="user-search"
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name or email..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
        <Select
          label="Filter by Role"
          placeholder="All roles"
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          options={ROLE_OPTIONS}
        />
      </div>

      <Table
        columns={columns}
        data={users}
        loading={loading}
        error={error}
        onRetry={loadUsers}
        emptyTitle="No users found"
        emptyDescription="Try clearing your search or role filter."
        renderMobileCard={(row) => {
          const isSelf = row.id === currentUser?.id;
          return (
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{row.name}</p>
                  <p className="text-xs text-slate-500 truncate">{row.email}</p>
                </div>
                <RoleBadge role={row.role} />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Manager: {row.role === 'user' ? row.manager?.name || '—' : 'N/A'}
                </span>
                <Badge tone={row.is_active ? 'active' : 'inactive'}>
                  {row.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" size="sm" onClick={() => openEditModal(row)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setResetTarget(row);
                    setResetPassword('');
                    setResetError('');
                  }}
                >
                  Reset PW
                </Button>
                {!isSelf && (
                  <Button
                    variant={row.is_active ? 'danger' : 'secondary'}
                    size="sm"
                    onClick={() => setToggleTarget(row)}
                  >
                    {row.is_active ? 'Deactivate' : 'Activate'}
                  </Button>
                )}
              </div>
            </div>
          );
        }}
      />

      <Pagination page={page} limit={limit} total={total} onPageChange={setPage} />

      {/* Create / Edit User Modal */}
      <Modal
        open={modalOpen}
        onClose={saving ? undefined : () => setModalOpen(false)}
        title={editingUser ? `Edit User: ${editingUser.name}` : 'Create New User'}
        size="md"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" form="admin-user-form" loading={saving}>
              {editingUser ? 'Save Changes' : 'Create User'}
            </Button>
          </>
        }
      >
        <form id="admin-user-form" onSubmit={handleSaveUser} noValidate className="space-y-4">
          {formError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <Input
            label="Full Name"
            value={formState.name}
            onChange={(e) => setFormState((p) => ({ ...p, name: e.target.value }))}
            error={fieldErrors.name}
            required
          />

          <Input
            label="Email Address"
            type="email"
            value={formState.email}
            onChange={(e) => setFormState((p) => ({ ...p, email: e.target.value }))}
            error={fieldErrors.email}
            required
          />

          <Select
            label="Role"
            value={formState.role}
            onChange={(e) =>
              setFormState((p) => ({
                ...p,
                role: e.target.value,
                manager_id: e.target.value === 'user' ? p.manager_id || managers[0]?.id || '' : '',
              }))
            }
            options={ROLE_OPTIONS}
            error={fieldErrors.role}
            required
          />

          {formState.role === 'user' && (
            <Select
              label="Assigned Manager"
              placeholder="Select an active manager"
              value={formState.manager_id}
              onChange={(e) =>
                setFormState((p) => ({ ...p, manager_id: e.target.value }))
              }
              options={managers.map((m) => ({
                value: m.id,
                label: `${m.name} (${m.email})`,
              }))}
              error={fieldErrors.manager_id}
              required
            />
          )}

          <Input
            label={editingUser ? 'New Password (Optional)' : 'Password (Optional)'}
            type="password"
            placeholder={
              editingUser
                ? 'Leave blank to keep existing password'
                : 'Leave blank to auto-generate a temporary password'
            }
            value={formState.password}
            onChange={(e) =>
              setFormState((p) => ({ ...p, password: e.target.value }))
            }
            error={fieldErrors.password}
            hint="Minimum 8 characters if specified"
          />
        </form>
      </Modal>

      {/* One-time Temporary Password Modal */}
      <Modal
        open={Boolean(tempPasswordInfo)}
        onClose={() => setTempPasswordInfo(null)}
        title="Temporary Password Generated"
        subtitle="Save this password now — it will not be shown again."
        size="sm"
        footer={
          <Button onClick={() => setTempPasswordInfo(null)}>Done</Button>
        }
      >
        {tempPasswordInfo && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">
              Account created for{' '}
              <strong className="text-slate-900">{tempPasswordInfo.email}</strong>.
            </p>
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 border border-slate-200 px-3 py-2.5 font-mono text-sm">
              <span className="break-all">{tempPasswordInfo.password}</span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(tempPasswordInfo.password);
                  setCopiedTemp(true);
                }}
              >
                {copiedTemp ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedTemp ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Activate / Deactivate Confirm */}
      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={handleConfirmToggleActive}
        loading={toggling}
        variant={toggleTarget?.is_active ? 'danger' : 'success'}
        title={toggleTarget?.is_active ? 'Deactivate User' : 'Activate User'}
        message={
          toggleTarget?.is_active
            ? `Deactivate ${toggleTarget?.name}? They will immediately lose access and cannot log in.`
            : `Reactivate ${toggleTarget?.name}? They will be able to sign in again.`
        }
        confirmLabel={toggleTarget?.is_active ? 'Deactivate' : 'Activate'}
      />

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={resetting ? undefined : () => setResetTarget(null)}
        title={`Reset Password: ${resetTarget?.name || ''}`}
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setResetTarget(null)}
              disabled={resetting}
            >
              Cancel
            </Button>
            <Button type="submit" form="reset-pw-form" loading={resetting}>
              Reset Password
            </Button>
          </>
        }
      >
        <form id="reset-pw-form" onSubmit={handleResetPassword} className="space-y-3">
          <Input
            label="New Password"
            type="password"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            error={resetError}
            hint="Minimum 8 characters"
            required
          />
        </form>
      </Modal>
    </div>
  );
}
