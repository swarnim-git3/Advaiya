import { Navigate } from 'react-router-dom';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { Spinner } from '../components/ui/Spinner';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { isAuthenticated, initializing, user } = useAuth();

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Spinner size="lg" label="Restoring session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }

  return children;
}
