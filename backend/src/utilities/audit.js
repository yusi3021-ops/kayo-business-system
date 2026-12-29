const { AuditLog } = require('../models');

async function logAudit({
  businessId,
  user = null,
  req = null,
  action,
  entity,
  entityId = null,
  details = {},
  session = null,
}) {
  try {
    const doc = {
      businessId,
      userId: user?._id || req?.user?._id || null,
      userName: user?.fullName || req?.user?.fullName || 'System',
      userRole: user?.role || req?.user?.role || 'SYSTEM',
      action,
      entity,
      entityId: entityId ? String(entityId) : null,
      details,
      ipAddress: req?.ip || req?.connection?.remoteAddress || '',
      userAgent: req?.headers?.['user-agent'] || '',
    };
    if (session) {
      await AuditLog.create([doc], { session });
    } else {
      await AuditLog.create(doc);
    }
  } catch (err) {
    console.error('[AUDIT ERROR]', err.message);
  }
}

module.exports = { logAudit };
