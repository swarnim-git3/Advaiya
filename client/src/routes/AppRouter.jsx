import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import ProtectedRoute from './ProtectedRoute';
import AppLayout from '../components/AppLayout';
import Login from '../pages/Login';
import UserExpenses from '../pages/UserExpenses';
import ManagerDashboard from '../pages/ManagerDashboard';
import AdminDashboard from '../pages/AdminDashboard';
import AdminUsers from '../pages/AdminUsers';
import AdminExpenses from '../pages/AdminExpenses';
import AdminCategories from '../pages/AdminCategories';
import NotFound from '../pages/NotFound';
import { Spinner } from '../components/ui/Spinner';

function RootRedirect() {
  const { isAuthenticated, initializing, user } = useAuth();
  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Spinner size="lg" label="Loading..." />
      </div>
    );
  }
  return (
    <Navigate
      to={isAuthenticated ? getHomePathForRole(user.role) : '/login'}
      replace
    />
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />

        {/* User Routes */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['user']}>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/expenses" element={<UserExpenses />} />
        </Route>

        {/* Manager Routes */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['manager']}>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/manager" element={<ManagerDashboard />} />
        </Route>

        {/* Admin Routes */}
        <Route
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<AdminUsers />} />
          <Route path="/admin/expenses" element={<AdminExpenses />} />
          <Route path="/admin/categories" element={<AdminCategories />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
