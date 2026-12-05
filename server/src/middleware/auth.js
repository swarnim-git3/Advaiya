const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const PUBLIC_USER_COLUMNS =
  'id, name, email, role, manager_id, is_active, created_at, updated_at';

const authenticate = asyncHandler(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
  }

  if (!env.jwtSecret) {
    throw new AppError(
      500,
      'AUTH_CONFIG_ERROR',
      'JWT secret is not configured on the server'
    );
  }

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch (err) {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token');
  }

  const userId = payload?.sub;
  if (!userId) {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token payload');
  }

  const supabase = getSupabase();
  const { data: user, error } = await supabase
    .from('users')
    .select(PUBLIC_USER_COLUMNS)
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to verify user session');
  }

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists');
  }

  if (!user.is_active) {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Your account has been deactivated');
  }

  req.user = user;
  next();
});

function authorize(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action')
      );
    }

    return next();
  };
}

module.exports = {
  authenticate,
  authorize,
  PUBLIC_USER_COLUMNS,
};
