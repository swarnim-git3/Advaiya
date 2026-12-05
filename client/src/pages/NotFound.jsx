import { Link } from 'react-router-dom';
import { getHomePathForRole, useAuth } from '../context/AuthContext';

export default function NotFound() {
  const { isAuthenticated, user } = useAuth();
  const target = isAuthenticated ? getHomePathForRole(user.role) : '/login';

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="max-w-md w-full text-center bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <p className="text-sm font-semibold text-indigo-600">404</p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Page Not Found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you requested does not exist or has moved.
        </p>
        <Link
          to={target}
          className="mt-5 inline-flex items-center justify-center px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
        >
          {isAuthenticated ? 'Go to Dashboard' : 'Back to Login'}
        </Link>
      </div>
    </div>
  );
}
