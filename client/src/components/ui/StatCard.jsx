const ACCENT = {
  indigo: 'bg-indigo-50 text-indigo-600',
  amber: 'bg-amber-50 text-amber-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  rose: 'bg-rose-50 text-rose-600',
  slate: 'bg-slate-100 text-slate-600',
};

export default function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  accent = 'indigo',
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 truncate">
            {label}
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-bold text-slate-900 truncate">
            {value}
          </p>
          {subtext && (
            <p className="mt-1 text-xs text-slate-500 truncate">{subtext}</p>
          )}
        </div>
        {Icon && (
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              ACCENT[accent] || ACCENT.indigo
            }`}
          >
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
