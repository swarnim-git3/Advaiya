const express = require('express');
const { authenticate } = require('../middleware/auth');
const categoryController = require('../controllers/categoryController');

const router = express.Router();

router.get('/', authenticate, categoryController.listActiveCategories);

module.exports = router;
