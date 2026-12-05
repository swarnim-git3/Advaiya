import { Loader2 } from 'lucide-react';

export function Spinner({ size = 'md', label }) {
  const sizeClass =
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-8 h-8' : 'w-6 h-6';

  return (
    <div className="inline-flex items-center gap-2 text-slate-600">
      <Loader2 className={`${sizeClass} animate-spin text-indigo-600`} />
      {label && <span className="text-sm">{label}</span>}
    </div>
  );
}

export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`animate-pulse rounded bg-slate-200 ${className}`} />;
}
