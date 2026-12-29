const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const { authenticator } = require('otplib');
const QRCode = require('qrcode');
const {
  Business,
  User,
  Session,
  Category,
  Product,
  ProductPrice,
  Supplier,
  StockPurchase,
  InventoryMovement,
  Sale,
  Commission,
  CommissionPayment,
  Expense,
  ExpenseCategory,
  CashSession,
  Refund,
  DailyClosing,
} = require('../models');
const env = require('../config/env');
const { isValidTimeHHMM } = require('../utilities/businessDay');
const { logAudit } = require('../utilities/audit');
const { signAccessToken, signRefreshToken } = require('../utilities/jwt');
const crypto = require('crypto');

async function getSettings(req, res, next) {
  try {
    const admin = await User.findById(req.user._id).lean();
    res.json({
      success: true,
      business: req.business,
      admin: {
        email: admin.email,
        fullName: admin.fullName,
        phone: admin.phone,
        googleLinked: Boolean(admin.googleId),
        googleEmail: admin.googleEmail,
        googleLinkedAt: admin.googleLinkedAt,
        twoFactorEnabled: Boolean(admin.twoFactorEnabled),
      },
      googleConfigured: Boolean(env.googleClientId),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Update System Name, Business-Day Times (ANY HH:mm including 00:00), Language, Calendar, COGS method.
 * Never alters historical business data or records!
 */
async function updateBusinessSettings(req, res, next) {
  try {
    const {
      systemName,
      businessDayStart,
      businessDayEnd,
      defaultLanguage,
      preferredCalendar,
      cogsMethod,
      unusualDiscountPercent,
      supplierReminderDays,
      phone,
      address,
    } = req.body;

    const biz = await Business.findById(req.businessId);
    const changes = {};

    if (systemName && String(systemName).trim()) {
      changes.systemName = { from: biz.systemName, to: String(systemName).trim() };
      biz.systemName = String(systemName).trim();
    }
    if (typeof businessDayStart !== 'undefined') {
      if (!isValidTimeHHMM(businessDayStart)) {
        return res.status(400).json({ success: false, message: 'Business-day start time must be HH:mm (e.g. 18:00 or 00:00).' });
      }
      changes.businessDayStart = { from: biz.businessDayStart, to: businessDayStart };
      biz.businessDayStart = businessDayStart;
    }
    if (typeof businessDayEnd !== 'undefined') {
      if (!isValidTimeHHMM(businessDayEnd)) {
        return res.status(400).json({ success: false, message: 'Business-day end time must be HH:mm (e.g. 18:00 or 00:00).' });
      }
      changes.businessDayEnd = { from: biz.businessDayEnd, to: businessDayEnd };
      biz.businessDayEnd = businessDayEnd;
    }
    if (defaultLanguage && ['am', 'en', 'ar'].includes(defaultLanguage)) {
      biz.defaultLanguage = defaultLanguage;
    }
    if (preferredCalendar && ['auto', 'ethiopian', 'gregorian'].includes(preferredCalendar)) {
      biz.preferredCalendar = preferredCalendar;
    }
    if (cogsMethod && ['weighted_average', 'fifo'].includes(cogsMethod)) {
      biz.cogsMethod = cogsMethod;
    }
    if (typeof unusualDiscountPercent !== 'undefined') {
      biz.unusualDiscountPercent = Math.max(0, Math.min(100, Number(unusualDiscountPercent) || 15));
    }
    if (typeof supplierReminderDays !== 'undefined') {
      biz.supplierReminderDays = Math.max(0, Math.min(60, Math.floor(Number(supplierReminderDays) || 3)));
    }
    if (typeof phone === 'string') biz.phone = phone.trim();
    if (typeof address === 'string') biz.address = address.trim();

    await biz.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'SETTINGS_UPDATED',
      entity: 'Business',
      entityId: biz._id,
      details: changes,
    });

    res.json({ success: true, message: 'Settings saved. Changes apply immediately.', business: biz });
  } catch (err) {
    next(err);
  }
}

/**
 * Link or CHANGE Admin's Google Account (previous Google account loses access immediately).
 */
async function linkOrChangeGoogleAccount(req, res, next) {
  try {
    const { idToken } = req.body;
    if (!env.googleClientId) {
      return res.status(400).json({
        success: false,
        message: 'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID in backend/.env.',
      });
    }
    if (!idToken) return res.status(400).json({ success: false, message: 'Google ID token is required.' });

    const client = new OAuth2Client(env.googleClientId);
    const ticket = await client.verifyIdToken({ idToken, audience: env.googleClientId });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email_verified) {
      return res.status(400).json({ success: false, message: 'Google account could not be verified.' });
    }

    const admin = await User.findById(req.user._id);
    const previousEmail = admin.googleEmail;
    admin.googleId = payload.sub;
    admin.googleEmail = String(payload.email).toLowerCase();
    admin.googleLinkedAt = new Date();
    admin.tokenVersion = (admin.tokenVersion || 0) + 1;
    await admin.save();

    // Revoke old sessions and issue fresh tokens for this Admin browser session
    await Session.updateMany({ userId: admin._id }, { $set: { revoked: true } });
    const payloadTok = { sub: admin._id.toString(), role: admin.role, businessId: admin.businessId.toString(), tokenVersion: admin.tokenVersion };
    const accessToken = signAccessToken(payloadTok);
    const refreshToken = signRefreshToken(payloadTok);
    await Session.create({
      businessId: admin.businessId,
      userId: admin._id,
      refreshTokenHash: crypto.createHash('sha256').update(refreshToken).digest('hex'),
      userAgent: req.headers['user-agent'] || '',
      ipAddress: req.ip || '',
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    });

    await logAudit({
      businessId: req.businessId,
      req,
      action: previousEmail ? 'GOOGLE_ACCOUNT_CHANGED' : 'GOOGLE_ACCOUNT_LINKED',
      entity: 'User',
      entityId: admin._id,
      details: { previousEmail, newGoogleEmail: admin.googleEmail },
    });

    res.json({
      success: true,
      message: previousEmail
        ? `Google account switched from ${previousEmail} to ${admin.googleEmail}. Previous account revoked.`
        : `Google account ${admin.googleEmail} linked successfully.`,
      googleEmail: admin.googleEmail,
      googleLinked: true,
      accessToken,
      refreshToken,
    });
  } catch (err) {
    next(err);
  }
}

async function unlinkGoogleAccount(req, res, next) {
  try {
    const admin = await User.findById(req.user._id);
    const previousEmail = admin.googleEmail;
    admin.googleId = null;
    admin.googleEmail = null;
    admin.googleLinkedAt = null;
    await admin.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'GOOGLE_ACCOUNT_UNLINKED',
      entity: 'User',
      entityId: admin._id,
      details: { previousEmail },
    });

    res.json({ success: true, message: 'Google account unlinked immediately.' });
  } catch (err) {
    next(err);
  }
}

async function changeAdminEmail(req, res, next) {
  try {
    const { newEmail, currentPassword } = req.body;
    if (!newEmail || !currentPassword) {
      return res.status(400).json({ success: false, message: 'New email and current password are required.' });
    }
    const admin = await User.findById(req.user._id).select('+passwordHash');
    const valid = await bcrypt.compare(String(currentPassword), admin.passwordHash);
    if (!valid) return res.status(400).json({ success: false, message: 'Current password is incorrect.' });

    const oldEmail = admin.email;
    admin.email = String(newEmail).trim().toLowerCase();
    await admin.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'ADMIN_EMAIL_CHANGED',
      entity: 'User',
      entityId: admin._id,
      details: { oldEmail, newEmail: admin.email },
    });

    res.json({ success: true, message: 'Admin email updated.', email: admin.email });
  } catch (err) {
    next(err);
  }
}

async function setupTwoFactor(req, res, next) {
  try {
    const admin = await User.findById(req.user._id);
    const secret = authenticator.generateSecret();
    admin.twoFactorSecret = secret;
    await admin.save();

    const otpauth = authenticator.keyuri(admin.email || 'admin', req.business.systemName || 'Kayo Business System', secret);
    const qrDataUrl = await QRCode.toDataURL(otpauth);

    res.json({ success: true, secret, qrDataUrl });
  } catch (err) {
    next(err);
  }
}

async function enableTwoFactor(req, res, next) {
  try {
    const { code } = req.body;
    const admin = await User.findById(req.user._id).select('+twoFactorSecret');
    if (!admin.twoFactorSecret) {
      return res.status(400).json({ success: false, message: 'Initiate 2FA setup first.' });
    }
    const valid = authenticator.verify({ token: String(code).trim(), secret: admin.twoFactorSecret });
    if (!valid) return res.status(400).json({ success: false, message: 'Invalid verification code.' });

    admin.twoFactorEnabled = true;
    await admin.save();
    await logAudit({ businessId: req.businessId, req, action: '2FA_ENABLED', entity: 'User', entityId: admin._id });
    res.json({ success: true, message: 'Two-factor authentication enabled.' });
  } catch (err) {
    next(err);
  }
}

async function disableTwoFactor(req, res, next) {
  try {
    const { currentPassword } = req.body;
    const admin = await User.findById(req.user._id).select('+passwordHash');
    const valid = await bcrypt.compare(String(currentPassword || ''), admin.passwordHash);
    if (!valid) return res.status(400).json({ success: false, message: 'Current password is incorrect.' });

    admin.twoFactorEnabled = false;
    admin.twoFactorSecret = null;
    await admin.save();
    await logAudit({ businessId: req.businessId, req, action: '2FA_DISABLED', entity: 'User', entityId: admin._id });
    res.json({ success: true, message: 'Two-factor authentication disabled.' });
  } catch (err) {
    next(err);
  }
}

/**
 * Full business-scoped JSON backup download for disaster recovery.
 */
async function exportBusinessBackup(req, res, next) {
  try {
    const bid = req.businessId;
    const [
      business,
      users,
      categories,
      products,
      productPrices,
      suppliers,
      stockPurchases,
      inventoryMovements,
      sales,
      commissions,
      commissionPayments,
      expenseCategories,
      expenses,
      cashSessions,
      refunds,
      dailyClosings,
    ] = await Promise.all([
      Business.findById(bid).lean(),
      User.find({ businessId: bid }).select('-passwordHash -twoFactorSecret').lean(),
      Category.find({ businessId: bid }).lean(),
      Product.find({ businessId: bid }).lean(),
      ProductPrice.find({ businessId: bid }).lean(),
      Supplier.find({ businessId: bid }).lean(),
      StockPurchase.find({ businessId: bid }).lean(),
      InventoryMovement.find({ businessId: bid }).lean(),
      Sale.find({ businessId: bid }).lean(),
      Commission.find({ businessId: bid }).lean(),
      CommissionPayment.find({ businessId: bid }).lean(),
      ExpenseCategory.find({ businessId: bid }).lean(),
      Expense.find({ businessId: bid }).lean(),
      CashSession.find({ businessId: bid }).lean(),
      Refund.find({ businessId: bid }).lean(),
      DailyClosing.find({ businessId: bid }).lean(),
    ]);

    await logAudit({ businessId: bid, req, action: 'BACKUP_EXPORTED', entity: 'Business', entityId: bid });

    const filename = `kayo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          version: '1.0',
          business,
          users,
          categories,
          products,
          productPrices,
          suppliers,
          stockPurchases,
          inventoryMovements,
          sales,
          commissions,
          commissionPayments,
          expenseCategories,
          expenses,
          cashSessions,
          refunds,
          dailyClosings,
        },
        null,
        2
      )
    );
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSettings,
  updateBusinessSettings,
  linkOrChangeGoogleAccount,
  unlinkGoogleAccount,
  changeAdminEmail,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  exportBusinessBackup,
};
