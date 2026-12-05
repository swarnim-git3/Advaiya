import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Wallet, ShieldCheck } from 'lucide-react';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import { Spinner } from '../components/ui/Spinner';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@demo.com', password: 'Admin@123' },
  { role: 'Manager', email: 'manager1@demo.com', password: 'Manager@123' },
  { role: 'User', email: 'alice@demo.com', password: 'User@123' },
];

export default function Login() {
  const { isAuthenticated, initializing, user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showDemoBox = import.meta.env.VITE_SHOW_DEMO === 'true';

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Spinner size="lg" label="Loading..." />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={getHomePathForRole(user.role)} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address';
    }

    if (!password) {
      nextErrors.password = 'Password is required';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setAuthError('');
    setSubmitting(true);
    try {
      const loggedInUser = await login(trimmedEmail, password);
      toast.success(`Welcome back, ${loggedInUser.name}`);
      navigate(getHomePathForRole(loggedInUser.role), { replace: true });
    } catch (err) {
      const norm = err.normalized;
      if (norm?.fieldErrors && Object.keys(norm.fieldErrors).length > 0) {
        setErrors(norm.fieldErrors);
      }
      setAuthError(norm?.message || 'Sign in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto space-y-5">
        <div className="text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-sm">
            <Wallet className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">
            Sign in to ExpenseFlow
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage expense requests, approvals, and spend insights
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {authError && (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {authError}
              </div>
            )}

            <Input
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              required
            />

            <div className="w-full">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(errors.password)}
                  className={`w-full rounded-lg border bg-white pl-3 pr-10 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 ${
                    errors.password ? 'border-rose-400' : 'border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600">{errors.password}</p>
              )}
            </div>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              loading={submitting}
            >
              Sign In
            </Button>
          </form>
        </div>

        {showDemoBox && (
          <div className="bg-indigo-50/70 rounded-2xl border border-indigo-200 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-indigo-800 mb-2.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Demo Credentials</span>
            </div>
            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <div
                  key={acc.email}
                  className="flex items-center justify-between gap-2 bg-white rounded-lg border border-indigo-100 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-800">{acc.role}:</span>{' '}
                    <span className="text-slate-600 break-all">{acc.email}</span>
                    <span className="text-slate-400"> / {acc.password}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword(acc.password);
                      setErrors({});
                      setAuthError('');
                    }}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 font-medium hover:bg-indigo-100"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
