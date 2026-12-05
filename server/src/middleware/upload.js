const multer = require('multer');
const AppError = require('../utils/AppError');
const {
  MAX_RECEIPT_SIZE_BYTES,
  ALLOWED_RECEIPT_MIME_TYPES,
} = require('../utils/constants');

const uploadReceipt = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RECEIPT_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_RECEIPT_MIME_TYPES[file.mimetype]) {
      return cb(
        new AppError(
          400,
          'INVALID_FILE_TYPE',
          'Only JPG, PNG, and PDF receipts are allowed'
        )
      );
    }
    return cb(null, true);
  },
});

module.exports = {
  uploadReceipt,
};
