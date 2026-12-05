const ROLES = Object.freeze({
  ADMIN: 'admin',
  MANAGER: 'manager',
  USER: 'user',
});

const EXPENSE_STATUSES = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
});

const MAX_EXPENSE_AGE_DAYS = 90;
const MAX_EXPENSE_AMOUNT = 1000000;
const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_RECEIPT_MIME_TYPES = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
});

const RECEIPT_BUCKET = 'receipts';
const SIGNED_URL_TTL_SECONDS = 60;
const INSIGHTS_TIMEZONE = 'Asia/Kolkata';
const BCRYPT_ROUNDS = 10;

module.exports = {
  ROLES,
  EXPENSE_STATUSES,
  MAX_EXPENSE_AGE_DAYS,
  MAX_EXPENSE_AMOUNT,
  MAX_RECEIPT_SIZE_BYTES,
  ALLOWED_RECEIPT_MIME_TYPES,
  RECEIPT_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  INSIGHTS_TIMEZONE,
  BCRYPT_ROUNDS,
};
