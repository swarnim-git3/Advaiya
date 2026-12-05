const { INSIGHTS_TIMEZONE } = require('./constants');

const YYYY_MM_DD_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Formats a Date into YYYY-MM-DD in the specified IANA timezone.
 */
function formatDateInTimeZone(date = new Date(), timeZone = INSIGHTS_TIMEZONE) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date (e.g. rejects 2026-02-30).
 */
function isValidCalendarDate(dateStr) {
  if (!YYYY_MM_DD_RE.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Shifts a YYYY-MM-DD string by `deltaDays` days and returns YYYY-MM-DD.
 */
function shiftDateString(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns the UTC ISO start/end boundaries for a local calendar day in Asia/Kolkata (+05:30).
 * Used for querying timestamptz columns consistently.
 */
function getDayUtcBounds(dateStr) {
  const start = new Date(`${dateStr}T00:00:00+05:30`);
  const end = new Date(`${dateStr}T23:59:59.999+05:30`);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

module.exports = {
  formatDateInTimeZone,
  isValidCalendarDate,
  shiftDateString,
  getDayUtcBounds,
};
