const bcrypt = require('bcryptjs');
const { User, UserPermission, Session } = require('../models');
const { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } = require('../utilities/permissionsCatalog');
const { logAudit } = require('../utilities/audit');

async function getUserPermMap(businessId, userId, role) {
  const overrides = await UserPermission.find({ businessId, userId }).lean();
  const map = {};
  const defaults = new Set(DEFAULT_ROLE_PERMISSIONS[role] || []);
  for (const p of PERMISSIONS) {
    map[p.key] = defaults.has(p.key);
  }
  for (const o of overrides) {
    map[o.permissionKey] = o.granted;
  }
  return map;
}

async function listUsers(req, res, next) {
  try {
    const { role, status } = req.query;
    const filter = { businessId: req.businessId };
    if (role && ['ADMIN', 'CASHIER', 'STOCK_MANAGER'].includes(role)) filter.role = role;
    if (status && ['active', 'suspended', 'deactivated'].includes(status)) filter.status = status;

    const users = await User.find(filter).sort({ createdAt: -1 }).lean();
    const enriched = await Promise.all(
      users.map(async (u) => ({
        id: u._id,
        role: u.role,
        fullName: u.fullName,
        email: u.email || null,
        username: u.username || null,
        phone: u.phone || '',
        status: u.status,
        commissionRate: u.commissionRate || 0,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        permissions: u.role === 'ADMIN' ? {} : await getUserPermMap(req.businessId, u._id, u.role),
      }))
    );

    res.json({ success: true, users: enriched, permissionCatalog: PERMISSIONS });
  } catch (err) {
    next(err);
  }
}

async function createStaffUser(req, res, next) {
  try {
    const { role, fullName, username, password, phone = '', commissionRate = 0, permissions = {} } = req.body;
    if (!['CASHIER', 'STOCK_MANAGER'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Role must be CASHIER or STOCK_MANAGER.' });
    }
    if (!fullName || !username || !password) {
      return res.status(400).json({ success: false, message: 'Full name, username, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const existing = await User.findOne({ businessId: req.businessId, username: cleanUsername });
    if (existing) {
      return res.status(409).json({ success: false, message: `Username "${cleanUsername}" is already taken.` });
    }

    const passwordHash = await bcrypt.hash(String(password), 12);
    const rate = role === 'CASHIER' ? Math.max(0, Math.min(100, Number(commissionRate) || 0)) : 0;

    const user = await User.create({
      businessId: req.businessId,
      role,
      fullName: String(fullName).trim(),
      username: cleanUsername,
      phone: String(phone).trim(),
      passwordHash,
      commissionRate: rate,
      status: 'active',
      createdBy: req.user._id,
    });

    // Save explicit permission profile
    const defaults = new Set(DEFAULT_ROLE_PERMISSIONS[role] || []);
    const permOps = PERMISSIONS.filter((p) => p.key !== 'admin.all').map((p) => ({
      updateOne: {
        filter: { businessId: req.businessId, userId: user._id, permissionKey: p.key },
        update: {
          $set: {
            granted: typeof permissions[p.key] === 'boolean' ? permissions[p.key] : defaults.has(p.key),
            updatedBy: req.user._id,
          },
        },
        upsert: true,
      },
    }));
    await UserPermission.bulkWrite(permOps);

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'USER_CREATED',
      entity: 'User',
      entityId: user._id,
      details: { role, username: cleanUsername, commissionRate: rate },
    });

    res.status(201).json({
      success: true,
      user: {
        id: user._id,
        role: user.role,
        fullName: user.fullName,
        username: user.username,
        phone: user.phone,
        status: user.status,
        commissionRate: user.commissionRate,
        permissions: await getUserPermMap(req.businessId, user._id, user.role),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateStaffUser(req, res, next) {
  try {
    const { id } = req.params;
    const { fullName, phone, commissionRate, status } = req.body;
    const user = await User.findOne({ _id: id, businessId: req.businessId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
    if (user.role === 'ADMIN') {
      return res.status(400).json({ success: false, message: 'Use Settings to manage the Admin account.' });
    }

    const oldRate = user.commissionRate;
    const oldStatus = user.status;

    if (fullName) user.fullName = String(fullName).trim();
    if (typeof phone === 'string') user.phone = phone.trim();
    if (user.role === 'CASHIER' && typeof commissionRate !== 'undefined') {
      user.commissionRate = Math.max(0, Math.min(100, Number(commissionRate) || 0));
    }
    if (status && ['active', 'suspended', 'deactivated'].includes(status)) {
      user.status = status;
      if (status !== 'active') {
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await Session.updateMany({ userId: user._id }, { $set: { revoked: true } });
      }
    }
    await user.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'USER_UPDATED',
      entity: 'User',
      entityId: user._id,
      details: { oldRate, newRate: user.commissionRate, oldStatus, newStatus: user.status },
    });

    res.json({
      success: true,
      message: 'Account updated.',
      user: {
        id: user._id,
        role: user.role,
        fullName: user.fullName,
        username: user.username,
        phone: user.phone,
        status: user.status,
        commissionRate: user.commissionRate,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateUserPermissions(req, res, next) {
  try {
    const { id } = req.params;
    const { permissions } = req.body;
    if (!permissions || typeof permissions !== 'object') {
      return res.status(400).json({ success: false, message: 'Permissions object required.' });
    }

    const user = await User.findOne({ _id: id, businessId: req.businessId });
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
    if (user.role === 'ADMIN') {
      return res.status(400).json({ success: false, message: 'Admin permissions cannot be restricted.' });
    }

    const validKeys = new Set(PERMISSIONS.filter((p) => p.key !== 'admin.all').map((p) => p.key));
    const ops = Object.entries(permissions)
      .filter(([key]) => validKeys.has(key))
      .map(([key, granted]) => ({
        updateOne: {
          filter: { businessId: req.businessId, userId: user._id, permissionKey: key },
          update: { $set: { granted: Boolean(granted), updatedBy: req.user._id } },
          upsert: true,
        },
      }));

    if (ops.length > 0) await UserPermission.bulkWrite(ops);

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'PERMISSIONS_UPDATED',
      entity: 'User',
      entityId: user._id,
      details: { updatedKeys: Object.keys(permissions) },
    });

    const updated = await getUserPermMap(req.businessId, user._id, user.role);
    res.json({ success: true, message: 'Permissions updated.', permissions: updated });
  } catch (err) {
    next(err);
  }
}

async function resetStaffPassword(req, res, next) {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    const user = await User.findOne({ _id: id, businessId: req.businessId });
    if (!user || user.role === 'ADMIN') {
      return res.status(404).json({ success: false, message: 'Staff account not found.' });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await Session.updateMany({ userId: user._id }, { $set: { revoked: true } });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'STAFF_PASSWORD_RESET',
      entity: 'User',
      entityId: user._id,
      details: { username: user.username },
    });

    res.json({ success: true, message: `Password reset for ${user.username}.` });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listUsers,
  createStaffUser,
  updateStaffUser,
  updateUserPermissions,
  resetStaffPassword,
};
