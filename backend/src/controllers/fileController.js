const { getGridFSFileInfo, openGridFSDownloadStream } = require('../config/storage');

async function streamFile(req, res, next) {
  try {
    const info = await getGridFSFileInfo(req.params.fileId);
    if (!info) return res.status(404).json({ success: false, message: 'File not found.' });

    res.setHeader('Content-Type', info.contentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const stream = openGridFSDownloadStream(req.params.fileId);
    stream.on('error', () => res.status(404).end());
    stream.pipe(res);
  } catch (err) {
    next(err);
  }
}

module.exports = { streamFile };
