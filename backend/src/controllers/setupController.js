const bcrypt = require('bcryptjs');
const { Business, User, Role, Permission, ExpenseCategory } = require('../models');
const env = require('../config/env');
const { PERMISSIONS } = require('../utilities/permissionsCatalog');
const { logAudit } = require('../utilities/audit');

const DEFAULT_EXPENSE_CATEGORIES = [
  'Transportation',
  'Electricity',
  'Rent',
  'Internet',
  'Maintenance',
  'Employee expenses',
  'Packaging',
  'Other',
];

async function getSetupStatus(req, res, next) {
  try {
    const count = await Business.countDocuments();
    const business = count > 0 ? await Business.findOne().select('systemName tagline defaultLanguage preferredCalendar businessDayStart businessDayEnd currency').lean() : null;
    res.json({
      success: true,
      initialized: count > 0,
      business,
      googleConfigured: Boolean(env.googleClientId),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * One-time SECURE initial Admin & Business setup.
 * Requires the SETUP_TOKEN from backend/.env (no hardcoded/default passwords anywhere).
 */
async function initializeSystem(req, res, next) {
  try {
    const existing = await Business.countDocuments();
    if (existing > 0) {
      return res.status(409).json({
        success: false,
        message: 'System is already initialized. Please sign in as Admin.',
      });
    }

    const {
      setupToken,
      systemName = 'Kayo Business System',
      fullName,
      email,
      password,
      phone = '',
      defaultLanguage = 'am',
      businessDayStart = '18:00',
      businessDayEnd = '18:00',
    } = req.body;

    if (!env.setupToken || setupToken !== env.setupToken) {
      return res.status(403).json({
        success: false,
        message: 'Invalid setup token. Check SETUP_TOKEN in backend/.env.',
      });
    }
    if (!fullName || !email || !password) {
      return res.status(400).json({ success: false, message: 'Full name, email, and password are required.' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ success: false, message: 'Admin password must be at least 8 characters.' });
    }

    const business = await Business.create({
      systemName: String(systemName).trim() || 'Kayo Business System',
      defaultLanguage: ['am', 'en', 'ar'].includes(defaultLanguage) ? defaultLanguage : 'am',
      businessDayStart,
      businessDayEnd,
      currency: 'ETB',
      timezone: 'Africa/Addis_Ababa',
    });

    const passwordHash = await bcrypt.hash(String(password), 12);
    const admin = await User.create({
      businessId: business._id,
      role: 'ADMIN',
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      phone: String(phone).trim(),
      passwordHash,
      status: 'active',
    });

    business.createdBy = admin._id;
    await business.save();

    // Seed roles
    await Role.insertMany([
      { businessId: business._id, code: 'ADMIN', name: 'Admin (Owner)', description: 'Full business control', isOptional: false },
      { businessId: business._id, code: 'CASHIER', name: 'Cashier', description: 'Sales, payments, permitted stats & commission', isOptional: false },
      { businessId: business._id, code: 'STOCK_MANAGER', name: 'Stock Manager', description: 'Optional inventory management role', isOptional: true },
    ]);

    // Seed canonical permissions catalog
    for (const p of PERMISSIONS) {
      await Permission.updateOne({ key: p.key }, { $set: p }, { upsert: true });
    }

    // Seed default expense categories
    await ExpenseCategory.insertMany(
      DEFAULT_EXPENSE_CATEGORIES.map((name) => ({
        businessId: business._id,
        name,
        isDefault: true,
        createdBy: admin._id,
      }))
    );

    await logAudit({
      businessId: business._id,
      user: admin,
      req,
      action: 'SYSTEM_INITIALIZED',
      entity: 'Business',
      entityId: business._id,
      details: { systemName: business.systemName, adminEmail: admin.email },
    });

    res.status(201).json({
      success: true,
      message: 'Kayo Business System initialized successfully. You can now sign in.',
      business: {
        id: business._id,
        systemName: business.systemName,
        currency: business.currency,
        businessDayStart: business.businessDayStart,
        businessDayEnd: business.businessDayEnd,
      },
      admin: {
        id: admin._id,
        fullName: admin.fullName,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getSetupStatus, initializeSystem };
