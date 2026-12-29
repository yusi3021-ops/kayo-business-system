/**
 * Strict backend RBAC & per-user permission middleware.
 * A user without permission can NEVER reach protected data via API or direct request.
 */

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: insufficient role privileges.',
      });
    }
    next();
  };
}

function requirePermission(...keys) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (req.user.role === 'ADMIN') return next();
    const ok = keys.every((k) => req.hasPermission(k));
    if (!ok) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: missing required permission (${keys.join(', ')}).`,
      });
    }
    next();
  };
}

function requireAnyPermission(...keys) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (req.user.role === 'ADMIN') return next();
    const ok = keys.some((k) => req.hasPermission(k));
    if (!ok) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: requires one of (${keys.join(', ')}).`,
      });
    }
    next();
  };
}

module.exports = {
  requireRole,
  requirePermission,
  requireAnyPermission,
};
