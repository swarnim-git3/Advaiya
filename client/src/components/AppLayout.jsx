import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Receipt,
  Users,
  Tags,
  CheckSquare,
  LogOut,
  KeyRound,
  Menu,
  X,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RoleBadge } from './ui/Badge';
import ChangePasswordModal from './ChangePasswordModal';

const NAV_BY_ROLE = {
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/expenses', label: 'All Expenses', icon: Receipt },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/categories', label: 'Categories', icon: Tags },
  ],
  manager: [{ to: '/manager', label: 'Approvals', icon: CheckSquare, end: true }],
  user: [{ to: '/expenses', label: 'My Expenses', icon: Receipt, end: true }],
};

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const renderNavLinks = (onItemClick) => (
    <nav className="space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onItemClick}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 font-semibold text-slate-900 truncate">
              <span className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </span>
              <span className="truncate">ExpenseFlow</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex items-center gap-2 text-right">
              <span className="text-sm font-medium text-slate-800 truncate max-w-[160px]">
                {user?.name}
              </span>
              <RoleBadge role={user?.role} />
            </div>

            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              aria-label="Change password"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100"
              title="Change password"
            >
              <KeyRound className="w-4 h-4" />
              <span className="hidden sm:inline">Password</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-sm font-medium text-slate-900">{user?.name}</span>
              <RoleBadge role={user?.role} />
            </div>
            {renderNavLinks(() => setMobileOpen(false))}
          </div>
        )}
      </header>

      {/* Main Content with Desktop Sidebar */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 py-6 flex gap-6">
        <aside className="hidden md:block w-56 shrink-0">
          <div className="sticky top-20 bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
            {renderNavLinks()}
          </div>
        </aside>

        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>

      <ChangePasswordModal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
      />
    </div>
  );
}
