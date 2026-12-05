const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const { BCRYPT_ROUNDS } = require('../utils/constants');
const { PUBLIC_USER_COLUMNS } = require('../middleware/auth');

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash: _ignored, ...safeUser } = user;
  return safeUser;
}

async function login({ email, password }) {
  if (!env.jwtSecret) {
    throw new AppError(500, 'AUTH_CONFIG_ERROR', 'JWT secret is not configured');
  }

  const supabase = getSupabase();
  const normalizedEmail = email.trim().toLowerCase();

  const { data: user, error } = await supabase
    .from('users')
    .select(`${PUBLIC_USER_COLUMNS}, password_hash`)
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Unable to process login');
  }

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password_hash);
  if (!isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (!user.is_active) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'Your account is deactivated. Please contact an administrator.'
    );
  }

  const token = jwt.sign(
    { sub: user.id, role: user.role },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return {
    token,
    expiresIn: env.jwtExpiresIn,
    user: sanitizeUser(user),
  };
}

async function getProfile(user) {
  const supabase = getSupabase();
  let manager = null;

  if (user.manager_id) {
    const { data: mgr, error } = await supabase
      .from('users')
      .select('id, name, email, is_active')
      .eq('id', user.manager_id)
      .maybeSingle();

    if (error) {
      throw new AppError(500, 'DB_ERROR', 'Failed to fetch assigned manager details');
    }
    manager = mgr || null;
  }

  return {
    ...user,
    manager,
  };
}

async function changePassword(userId, { currentPassword, newPassword }) {
  const supabase = getSupabase();

  const { data: user, error } = await supabase
    .from('users')
    .select('id, password_hash')
    .eq('id', userId)
    .maybeSingle();

  if (error || !user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const matches = await bcrypt.compare(currentPassword, user.password_hash);
  if (!matches) {
    throw new AppError(
      400,
      'INVALID_CURRENT_PASSWORD',
      'Current password is incorrect'
    );
  }

  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const { error: updateError } = await supabase
    .from('users')
    .update({ password_hash: newHash })
    .eq('id', userId);

  if (updateError) {
    throw new AppError(500, 'DB_ERROR', 'Failed to update password');
  }

  return { message: 'Password updated successfully' };
}

module.exports = {
  login,
  getProfile,
  changePassword,
};
