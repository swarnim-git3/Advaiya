const asyncHandler = require('../utils/asyncHandler');
const adminUserService = require('../services/adminUserService');

const listUsers = asyncHandler(async (req, res) => {
  const result = await adminUserService.listUsers(req.query);
  res.status(200).json(result);
});

const createUser = asyncHandler(async (req, res) => {
  const result = await adminUserService.createUser(req.body);
  res.status(201).json(result);
});

const updateUser = asyncHandler(async (req, res) => {
  const result = await adminUserService.updateUser(
    req.params.id,
    req.user.id,
    req.body
  );
  res.status(200).json(result);
});

module.exports = {
  listUsers,
  createUser,
  updateUser,
};
