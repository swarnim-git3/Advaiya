const { createClient } = require('@supabase/supabase-js');
const env = require('./env');
const AppError = require('../utils/AppError');

const hasValidConfig =
  Boolean(env.supabaseUrl) &&
  Boolean(env.supabaseServiceRoleKey) &&
  !env.supabaseUrl.includes('your-project-ref');

const supabase = hasValidConfig
  ? createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null;

function getSupabase() {
  if (!hasValidConfig || !supabase) {
    throw new AppError(
      503,
      'DB_NOT_CONFIGURED',
      'Supabase URL or service role key is not configured'
    );
  }
  return supabase;
}

module.exports = {
  supabase,
  hasValidConfig,
  getSupabase,
};
