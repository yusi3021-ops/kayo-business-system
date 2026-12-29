const multer = require('multer');
const env = require('../config/env');
const { ALLOWED_MIME_TYPES } = require('../config/storage');

const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: {
    fileSize: env.maxUploadMb * 1024 * 1024,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new Error('Invalid file type. Allowed: JPEG, PNG, WEBP, GIF, PDF.'));
    }
    cb(null, true);
  },
});

module.exports = { upload };
