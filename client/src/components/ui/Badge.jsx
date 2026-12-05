const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  cancelled: 'bg-slate-100 text-slate-700 border-slate-200',
};

const ROLE_STYLES = {
  admin: 'bg-purple-50 text-purple-800 border-purple-200',
  manager: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  user: 'bg-sky-50 text-sky-800 border-sky-200',
};

export default function Badge({ children, tone = 'neutral', className = '' }) {
  const toneClass =
    STATUS_STYLES[tone] ||
    ROLE_STYLES[tone] ||
    (tone === 'active'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : tone === 'inactive'
      ? 'bg-slate-100 text-slate-600 border-slate-200'
      : 'bg-slate-100 text-slate-700 border-slate-200');

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border capitalize ${toneClass} ${className}`}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }) {
  return <Badge tone={status}>{status || 'unknown'}</Badge>;
}

export function RoleBadge({ role }) {
  return <Badge tone={role}>{role || 'user'}</Badge>;
}
