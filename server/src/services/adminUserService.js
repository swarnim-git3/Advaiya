const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const { BCRYPT_ROUNDS, ROLES, EXPENSE_STATUSES } = require('../utils/constants');
const { sanitizeSearchTerm } = require('../utils/sanitize');
const { PUBLIC_USER_COLUMNS } = require('../middleware/auth');

function generateTemporaryPassword() {
  return `Tmp@${crypto.randomBytes(6).toString('hex')}`;
}

async function assertValidActiveManager(supabase, managerId) {
  if (!managerId) {
    throw new AppError(
      400,
      'MANAGER_REQUIRED',
      'manager_id is required when user role is "user"'
    );
  }

  const { data: manager, error } = await supabase
    .from('users')
    .select('id, role, is_active')
    .eq('id', managerId)
    .maybeSingle();

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to validate assigned manager');
  }

  if (!manager || manager.role !== ROLES.MANAGER) {
    throw new AppError(
      400,
      'INVALID_MANAGER',
      'manager_id must reference an existing user with role "manager"'
    );
  }

  if (!manager.is_active) {
    throw new AppError(
      400,
      'INACTIVE_MANAGER',
      'Assigned manager is inactive. Please select an active manager.'
    );
  }
}

async function listUsers({ search, role, is_active, page, limit }) {
  const supabase = getSupabase();
  const offset = (page - 1) * limit;

  let query = supabase
    .from('users')
    .select(PUBLIC_USER_COLUMNS, { count: 'exact' });

  if (role) {
    query = query.eq('role', role);
  }

  if (typeof is_active === 'boolean') {
    query = query.eq('is_active', is_active);
  }

  if (search) {
    const clean = sanitizeSearchTerm(search);
    if (clean) {
      query = query.or(`name.ilike.%${clean}%,email.ilike.%${clean}%`);
    }
  }

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    throw new AppError(500, 'DB_ERROR', 'Failed to fetch users');
  }

  // Enrich with manager summary in a single lookup if needed
  const managerIds = [...new Set((data || []).map((u) => u.manager_id).filter(Boolean))];
  let managerMap = {};
  if (managerIds.length > 0) {
    const { data: managers, error: mgrError } = await supabase
      .from('users')
      .select('id, name, email')
      .in('id', managerIds);

    if (mgrError) {
      throw new AppError(500, 'DB_ERROR', 'Failed to fetch manager details');
    }
    managerMap = Object.fromEntries((managers || []).map((m) => [m.id, m]));
  }

  const enriched = (data || []).map((u) => ({
    ...u,
    manager: u.manager_id ? managerMap[u.manager_id] || null : null,
  }));

  return {
    data: enriched,
    total: count || 0,
    page,
    limit,
  };
}

async function createUser({ name, email, role, password, manager_id }) {
  const supabase = getSupabase();
  const normalizedEmail = email.trim().toLowerCase();

  const { data: existing, error: existingErr } = await supabase
    .from('users')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle();

  if (existingErr) {
    throw new AppError(500, 'DB_ERROR', 'Failed to check email uniqueness');
  }

  if (existing) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'A user with this email already exists');
  }

  let resolvedManagerId = null;
  if (role === ROLES.USER) {
    await assertValidActiveManager(supabase, manager_id);
    resolvedManagerId = manager_id;
  }

  const temporaryPassword = password ? undefined : generateTemporaryPassword();
  const rawPassword = password || temporaryPassword;
  const password_hash = await bcrypt.hash(rawPassword, BCRYPT_ROUNDS);

  const { data: created, error: insertError } = await supabase
    .from('users')
    .insert({
      name: name.trim(),
      email: normalizedEmail,
      password_hash,
      role,
      manager_id: resolvedManagerId,
      is_active: true,
    })
    .select(PUBLIC_USER_COLUMNS)
    .single();

  if (insertError) {
    if (insertError.code === '23505') {
      throw new AppError(409, 'DUPLICATE_EMAIL', 'A user with this email already exists');
    }
    throw new AppError(500, 'DB_ERROR', 'Failed to create user');
  }

  return temporaryPassword
    ? { user: created, temporaryPassword }
    : { user: created };
}

async function updateUser(targetUserId, actorId, updates) {
  const supabase = getSupabase();

  const { data: existing, error: fetchError } = await supabase
    .from('users')
    .select(PUBLIC_USER_COLUMNS)
    .eq('id', targetUserId)
    .maybeSingle();

  if (fetchError) {
    throw new AppError(500, 'DB_ERROR', 'Failed to load user');
  }

  if (!existing) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  // Prevent admin from deactivating or demoting themselves
  if (targetUserId === actorId) {
    if (updates.is_active === false) {
      throw new AppError(
        400,
        'SELF_DEACTIVATION_FORBIDDEN',
        'Administrators cannot deactivate their own account'
      );
    }
    if (updates.role !== undefined && updates.role !== ROLES.ADMIN) {
      throw new AppError(
        400,
        'SELF_DEMOTION_FORBIDDEN',
        'Administrators cannot demote their own role'
      );
    }
  }

  const nextRole = updates.role !== undefined ? updates.role : existing.role;
  const nextIsActive =
    updates.is_active !== undefined ? updates.is_active : existing.is_active;

  // Block deactivating or changing role of a manager with pending assigned expenses
  const isDeactivatingManager =
    existing.role === ROLES.MANAGER && existing.is_active && nextIsActive === false;
  const isReassigningManagerRole =
    existing.role === ROLES.MANAGER && nextRole !== ROLES.MANAGER;

  if (isDeactivatingManager || isReassigningManagerRole) {
    const { count: pendingCount, error: pendingErr } = await supabase
      .from('expenses')
      .select('id', { count: 'exact', head: true })
      .eq('manager_id', targetUserId)
      .eq('status', EXPENSE_STATUSES.PENDING);

    if (pendingErr) {
      throw new AppError(500, 'DB_ERROR', 'Failed to check manager pending expenses');
    }

    if ((pendingCount || 0) > 0) {
      throw new AppError(
        409,
        'MANAGER_HAS_PENDING_EXPENSES',
        `Cannot ${isDeactivatingManager ? 'deactivate' : 'change role of'} this manager because ${pendingCount} pending expense(s) are still assigned to them`,
        { pendingCount }
      );
    }
  }

  const patch = {};

  if (updates.name !== undefined) {
    patch.name = updates.name.trim();
  }

  if (updates.email !== undefined) {
    const normalizedEmail = updates.email.trim().toLowerCase();
    if (normalizedEmail !== existing.email) {
      const { data: emailClash } = await supabase
        .from('users')
        .select('id')
        .eq('email', normalizedEmail)
        .neq('id', targetUserId)
        .maybeSingle();

      if (emailClash) {
        throw new AppError(409, 'DUPLICATE_EMAIL', 'A user with this email already exists');
      }
      patch.email = normalizedEmail;
    }
  }

  if (updates.role !== undefined) {
    patch.role = updates.role;
  }

  if (updates.is_active !== undefined) {
    patch.is_active = updates.is_active;
  }

  if (nextRole === ROLES.USER) {
    const candidateManagerId =
      updates.manager_id !== undefined ? updates.manager_id : existing.manager_id;
    if (candidateManagerId === targetUserId) {
      throw new AppError(400, 'INVALID_MANAGER', 'A user cannot be their own manager');
    }
    await assertValidActiveManager(supabase, candidateManagerId);
    patch.manager_id = candidateManagerId;
  } else {
    patch.manager_id = null;
  }

  if (updates.password !== undefined) {
    patch.password_hash = await bcrypt.hash(updates.password, BCRYPT_ROUNDS);
  }

  if (Object.keys(patch).length === 0) {
    return { user: existing };
  }

  const { data: updated, error: updateError } = await supabase
    .from('users')
    .update(patch)
    .eq('id', targetUserId)
    .select(PUBLIC_USER_COLUMNS)
    .single();

  if (updateError) {
    if (updateError.code === '23505') {
      throw new AppError(409, 'DUPLICATE_EMAIL', 'A user with this email already exists');
    }
    throw new AppError(500, 'DB_ERROR', 'Failed to update user');
  }

  return { user: updated };
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
};
