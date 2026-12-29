const { User, UserPermission, Business } = require('../models');
const { verifyAccessToken } = require('../utilities/jwt');
const { DEFAULT_ROLE_PERMISSIONS } = require('../utilities/permissionsCatalog');

async function getUserEffectivePermissions(user) {
  if (user.role === 'ADMIN') {
    return new Set(DEFAULT_ROLE_PERMISSIONS.ADMIN);
  }
  const overrides = await UserPermission.find({
    businessId: user.businessId,
    userId: user._id,
  }).lean();

  const perms = new Set();
  if (overrides.length === 0) {
    (DEFAULT_ROLE_PERMISSIONS[user.role] || []).forEach((k) => perms.add(k));
  } else {
    const overrideMap = new Map(overrides.map((o) => [o.permissionKey, o.granted]));
    // Start from defaults and apply explicit overrides
    (DEFAULT_ROLE_PERMISSIONS[user.role] || []).forEach((k) => {
      if (!overrideMap.has(k) || overrideMap.get(k) === true) perms.add(k);
    });
    overrides.forEach((o) => {
      if (o.granted) perms.add(o.permissionKey);
      else perms.delete(o.permissionKey);
    });
  }
  return perms;
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : req.query.token || '';
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const decoded = verifyAccessToken(token);
    if (decoded.stage === '2fa') {
      return res.status(401).json({ success: false, message: 'Two-factor verification incomplete.' });
    }

    const user = await User.findById(decoded.sub).lean();
    if (!user) {
      return res.status(401).json({ success: false, message: 'Account not found.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: user.status === 'suspended' ? 'Your account is suspended.' : 'Your account is deactivated.',
      });
    }
    if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
      return res.status(401).json({ success: false, message: 'Session invalidated. Please log in again.' });
    }

    const business = await Business.findById(user.businessId).lean();
    if (!business || business.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Business account is inactive.' });
    }

    const permSet = await getUserEffectivePermissions(user);
    req.user = user;
    req.business = business;
    req.businessId = business._id;
    req.permissions = Array.from(permSet);
    req.hasPermission = (key) => user.role === 'ADMIN' || permSet.has('admin.all') || permSet.has(key);

    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session token.' });
  }
}

module.exports = { authenticate, getUserEffectivePermissions };
