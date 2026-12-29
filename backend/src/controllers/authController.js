const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { authenticator } = require('otplib');
const { User, Session, Business } = require('../models');
const env = require('../config/env');
const { signAccessToken, signRefreshToken, signTwoFactorToken, verifyRefreshToken, verifyAccessToken } = require('../utilities/jwt');
const { getUserEffectivePermissions } = require('../middleware/auth');
const { logAudit } = require('../utilities/audit');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function issueAuthTokens(user, req) {
  const payload = { sub: user._id.toString(), role: user.role, businessId: user.businessId.toString(), tokenVersion: user.tokenVersion || 0 };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);

  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  await Session.create({
    businessId: user.businessId,
    userId: user._id,
    refreshTokenHash: hashToken(refreshToken),
    userAgent: req.headers['user-agent'] || '',
    ipAddress: req.ip || '',
    expiresAt,
  });

  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  return { accessToken, refreshToken };
}

function serializeUser(user, permissions = []) {
  return {
    id: user._id,
    businessId: user.businessId,
    role: user.role,
    fullName: user.fullName,
    email: user.email || null,
    username: user.username || null,
    phone: user.phone || '',
    status: user.status,
    commissionRate: user.commissionRate || 0,
    googleEmail: user.googleEmail || null,
    googleLinked: Boolean(user.googleId),
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    language: user.language || null,
    calendar: user.calendar || null,
    permissions,
    lastLoginAt: user.lastLoginAt,
  };
}

/**
 * Login:
 * - ADMIN logs in with EMAIL + PASSWORD
 * - CASHIER / STOCK_MANAGER log in with USERNAME + PASSWORD
 */
async function login(req, res, next) {
  try {
    const { loginType, email, username, password } = req.body;
    if (!password) {
      return res.status(400).json({ success: false, message: 'Password is required.' });
    }

    let user;
    if (loginType === 'admin' || email) {
      if (!email) return res.status(400).json({ success: false, message: 'Admin email is required.' });
      user = await User.findOne({ email: String(email).trim().toLowerCase(), role: 'ADMIN' }).select('+passwordHash +twoFactorSecret');
    } else {
      if (!username) return res.status(400).json({ success: false, message: 'Username is required.' });
      user = await User.findOne({
        username: String(username).trim().toLowerCase(),
        role: { $in: ['CASHIER', 'STOCK_MANAGER'] },
      }).select('+passwordHash');
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }
    if (user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: user.status === 'suspended' ? 'Account is suspended. Contact Admin.' : 'Account is deactivated.',
      });
    }

    const match = await bcrypt.compare(String(password), user.passwordHash);
    if (!match) {
      return res.status(401).json({ success: false, message: 'Invalid credentials.' });
    }

    // Optional 2FA for Admin
    if (user.role === 'ADMIN' && user.twoFactorEnabled && user.twoFactorSecret) {
      const twoFactorToken = signTwoFactorToken({ sub: user._id.toString(), businessId: user.businessId.toString() });
      return res.json({
        success: true,
        requiresTwoFactor: true,
        twoFactorToken,
        message: 'Enter your 6-digit authenticator code.',
      });
    }

    const tokens = await issueAuthTokens(user, req);
    const permSet = await getUserEffectivePermissions(user);
    const business = await Business.findById(user.businessId).lean();

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'LOGIN',
      entity: 'User',
      entityId: user._id,
      details: { role: user.role },
    });

    res.json({
      success: true,
      ...tokens,
      user: serializeUser(user, Array.from(permSet)),
      business,
    });
  } catch (err) {
    next(err);
  }
}

async function verifyTwoFactorLogin(req, res, next) {
  try {
    const { twoFactorToken, code } = req.body;
    if (!twoFactorToken || !code) {
      return res.status(400).json({ success: false, message: 'Token and 6-digit code are required.' });
    }
    const decoded = verifyAccessToken(twoFactorToken);
    if (decoded.stage !== '2fa') {
      return res.status(400).json({ success: false, message: 'Invalid 2FA token.' });
    }

    const user = await User.findById(decoded.sub).select('+twoFactorSecret');
    if (!user || user.status !== 'active' || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return res.status(401).json({ success: false, message: '2FA verification failed.' });
    }

    const valid = authenticator.verify({ token: String(code).trim(), secret: user.twoFactorSecret });
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid authenticator code.' });
    }

    const tokens = await issueAuthTokens(user, req);
    const permSet = await getUserEffectivePermissions(user);
    const business = await Business.findById(user.businessId).lean();

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'LOGIN_2FA',
      entity: 'User',
      entityId: user._id,
    });

    res.json({
      success: true,
      ...tokens,
      user: serializeUser(user, Array.from(permSet)),
      business,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Admin Google OAuth Sign-In (verifies Google ID token strictly via google-auth-library)
 */
async function googleLogin(req, res, next) {
  try {
    const { idToken } = req.body;
    if (!env.googleClientId) {
      return res.status(400).json({
        success: false,
        message: 'Google OAuth is not configured. Set GOOGLE_CLIENT_ID in backend/.env.',
      });
    }
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Google ID token is required.' });
    }

    const client = new OAuth2Client(env.googleClientId);
    const ticket = await client.verifyIdToken({ idToken, audience: env.googleClientId });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email_verified) {
      return res.status(401).json({ success: false, message: 'Invalid or unverified Google account.' });
    }

    const user = await User.findOne({ googleId: payload.sub, role: 'ADMIN' });
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'This Google account is not linked to any Admin account. Link it in Admin Settings first.',
      });
    }
    if (user.status !== 'active') {
      return res.status(403).json({ success: false, message: 'Admin account is inactive.' });
    }

    const tokens = await issueAuthTokens(user, req);
    const permSet = await getUserEffectivePermissions(user);
    const business = await Business.findById(user.businessId).lean();

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'LOGIN_GOOGLE',
      entity: 'User',
      entityId: user._id,
      details: { googleEmail: payload.email },
    });

    res.json({
      success: true,
      ...tokens,
      user: serializeUser(user, Array.from(permSet)),
      business,
    });
  } catch (err) {
    next(err);
  }
}

async function refreshToken(req, res, next) {
  try {
    const { refreshToken: token } = req.body;
    if (!token) return res.status(400).json({ success: false, message: 'Refresh token required.' });

    const decoded = verifyRefreshToken(token);
    const tokenHash = hashToken(token);
    const session = await Session.findOne({
      userId: decoded.sub,
      refreshTokenHash: tokenHash,
      revoked: false,
    });
    if (!session) {
      return res.status(401).json({ success: false, message: 'Session revoked or expired.' });
    }

    const user = await User.findById(decoded.sub);
    if (!user || user.status !== 'active' || (user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
      return res.status(401).json({ success: false, message: 'Session invalidated.' });
    }

    const accessToken = signAccessToken({
      sub: user._id.toString(),
      role: user.role,
      businessId: user.businessId.toString(),
      tokenVersion: user.tokenVersion || 0,
    });

    res.json({ success: true, accessToken });
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Invalid refresh token.' });
  }
}

async function logout(req, res, next) {
  try {
    const { refreshToken: token } = req.body;
    if (token) {
      await Session.updateOne({ refreshTokenHash: hashToken(token) }, { $set: { revoked: true } });
    }
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
}

async function getMe(req, res, next) {
  try {
    res.json({
      success: true,
      user: serializeUser(req.user, req.permissions),
      business: req.business,
      googleConfigured: Boolean(env.googleClientId),
    });
  } catch (err) {
    next(err);
  }
}

async function changeOwnPassword(req, res, next) {
  try {
    const { oldPassword, newPassword } = req.body;
    if (!oldPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Old and new passwords are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    const valid = await bcrypt.compare(String(oldPassword), user.passwordHash);
    if (!valid) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 12);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await Session.updateMany({ userId: user._id }, { $set: { revoked: true } });
    const tokens = await issueAuthTokens(user, req);

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'PASSWORD_CHANGED',
      entity: 'User',
      entityId: user._id,
    });

    res.json({ success: true, message: 'Password updated successfully.', ...tokens });
  } catch (err) {
    next(err);
  }
}

async function updateOwnPreferences(req, res, next) {
  try {
    const { language, calendar, fullName, phone } = req.body;
    const update = {};
    if (language && ['am', 'en', 'ar'].includes(language)) update.language = language;
    if (calendar && ['auto', 'ethiopian', 'gregorian'].includes(calendar)) update.calendar = calendar;
    if (fullName) update.fullName = String(fullName).trim();
    if (typeof phone === 'string') update.phone = phone.trim();

    const user = await User.findByIdAndUpdate(req.user._id, { $set: update }, { new: true }).lean();
    res.json({ success: true, user: serializeUser(user, req.permissions) });
  } catch (err) {
    next(err);
  }
}

async function requestPasswordReset(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });
    const user = await User.findOne({ email: String(email).trim().toLowerCase(), role: 'ADMIN' });
    // Always return generic message to prevent email enumeration
    if (!user) {
      return res.json({ success: true, message: 'If an Admin account exists with that email, a reset link has been generated.' });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    user.passwordResetTokenHash = hashToken(rawToken);
    user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'PASSWORD_RESET_REQUESTED',
      entity: 'User',
      entityId: user._id,
    });

    res.json({
      success: true,
      message: 'Password reset token generated (valid for 30 minutes).',
      // Only expose token in development when SMTP is not configured
      ...(env.nodeEnv !== 'production' && !env.smtpHost ? { devResetToken: rawToken } : {}),
    });
  } catch (err) {
    next(err);
  }
}

async function confirmPasswordReset(req, res, next) {
  try {
    const { email, token, newPassword } = req.body;
    if (!email || !token || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ success: false, message: 'Valid email, reset token, and 8+ char password are required.' });
    }

    const user = await User.findOne({
      email: String(email).trim().toLowerCase(),
      role: 'ADMIN',
      passwordResetTokenHash: hashToken(String(token)),
      passwordResetExpiresAt: { $gt: new Date() },
    }).select('+passwordResetTokenHash +passwordResetExpiresAt');

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 12);
    user.passwordResetTokenHash = null;
    user.passwordResetExpiresAt = null;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await Session.updateMany({ userId: user._id }, { $set: { revoked: true } });

    await logAudit({
      businessId: user.businessId,
      user,
      req,
      action: 'PASSWORD_RESET_COMPLETED',
      entity: 'User',
      entityId: user._id,
    });

    res.json({ success: true, message: 'Password reset successful. Please sign in.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  verifyTwoFactorLogin,
  googleLogin,
  refreshToken,
  logout,
  getMe,
  changeOwnPassword,
  updateOwnPreferences,
  requestPasswordReset,
  confirmPasswordReset,
  serializeUser,
};
