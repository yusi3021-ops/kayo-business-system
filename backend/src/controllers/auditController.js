const { AuditLog } = require('../models');

async function listAuditLogs(req, res, next) {
  try {
    const { action, entity, limit = 150 } = req.query;
    const filter = { businessId: req.businessId };
    if (action) filter.action = action;
    if (entity) filter.entity = entity;

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Number(limit) || 150))
      .lean();
    res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
}

module.exports = { listAuditLogs };
