const { getSupabase } = require('../config/supabase');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const getHealth = asyncHandler(async (_req, res) => {
  const supabase = getSupabase();

  const { error } = await supabase
    .from('users')
    .select('id', { count: 'exact', head: true });

  if (error) {
    throw new AppError(
      503,
      'DB_UNAVAILABLE',
      'Unable to reach Supabase Postgres',
      { reason: error.message }
    );
  }

  res.status(200).json({
    status: 'ok',
    db: 'connected',
    timestamp: new Date().toISOString(),
  });
});

module.exports = {
  getHealth,
};
