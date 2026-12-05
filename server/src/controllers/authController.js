const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  res.status(200).json(result);
});

const getMe = asyncHandler(async (req, res) => {
  const profile = await authService.getProfile(req.user);
  res.status(200).json({ user: profile });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user.id, req.body);
  res.status(200).json(result);
});

module.exports = {
  login,
  getMe,
  changePassword,
};
