const { Readable } = require('stream');
const mongoose = require('mongoose');
const { getGridFSBucket } = require('./db');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

async function saveBufferToGridFS({ buffer, filename, contentType, metadata = {} }) {
  if (!ALLOWED_MIME_TYPES.has(contentType)) {
    throw Object.assign(new Error('Unsupported file type. Only JPEG, PNG, WEBP, GIF, and PDF are allowed.'), {
      statusCode: 400,
    });
  }

  const bucket = getGridFSBucket();
  const safeName = String(filename || 'upload')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(safeName, {
      contentType,
      metadata: {
        ...metadata,
        uploadedAt: new Date().toISOString(),
      },
    });

    Readable.from(buffer)
      .pipe(uploadStream)
      .on('error', reject)
      .on('finish', () => {
        resolve({
          fileId: uploadStream.id.toString(),
          filename: safeName,
          contentType,
          size: buffer.length,
        });
      });
  });
}

async function getGridFSFileInfo(fileId) {
  if (!mongoose.Types.ObjectId.isValid(fileId)) return null;
  const bucket = getGridFSBucket();
  const files = await bucket.find({ _id: new mongoose.Types.ObjectId(fileId) }).toArray();
  return files[0] || null;
}

function openGridFSDownloadStream(fileId) {
  const bucket = getGridFSBucket();
  return bucket.openDownloadStream(new mongoose.Types.ObjectId(fileId));
}

async function deleteGridFSFile(fileId) {
  if (!fileId || !mongoose.Types.ObjectId.isValid(fileId)) return;
  const bucket = getGridFSBucket();
  try {
    await bucket.delete(new mongoose.Types.ObjectId(fileId));
  } catch {
    // Ignore if already deleted
  }
}

module.exports = {
  ALLOWED_MIME_TYPES,
  saveBufferToGridFS,
  getGridFSFileInfo,
  openGridFSDownloadStream,
  deleteGridFSFile,
};
