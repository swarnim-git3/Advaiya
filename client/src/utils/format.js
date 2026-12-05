const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

export function formatINR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return inrFormatter.format(0);
  return inrFormatter.format(num);
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  // Parse YYYY-MM-DD safely in IST without UTC day-shift
  const d = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00+05:30`)
    : new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return dateFormatter.format(d);
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return dateTimeFormatter.format(d);
}

export function getTodayIST() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getMonthStartIST() {
  return `${getTodayIST().slice(0, 7)}-01`;
}

export function normalizeApiError(error) {
  const status = error?.response?.status || 0;
  const apiErr = error?.response?.data?.error;

  const fieldErrors = {};
  if (Array.isArray(apiErr?.details)) {
    for (const item of apiErr.details) {
      if (item?.field && item?.message) {
        fieldErrors[item.field] = item.message;
      }
    }
  }

  let message =
    apiErr?.message ||
    (error?.code === 'ERR_NETWORK'
      ? 'Unable to reach the server. Please check your connection.'
      : error?.message || 'Something went wrong. Please try again.');

  return {
    status,
    code: apiErr?.code || 'UNKNOWN_ERROR',
    message,
    details: apiErr?.details,
    fieldErrors,
  };
}
