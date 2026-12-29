const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    businessId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Business',
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['ADMIN', 'CASHIER', 'STOCK_MANAGER'],
      required: true,
      index: true,
    },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    // Admin logs in with EMAIL + PASSWORD
    email: { type: String, trim: true, lowercase: true, sparse: true },
    // Cashier & Stock Manager log in with USERNAME + PASSWORD
    username: { type: String, trim: true, lowercase: true, sparse: true },
    phone: { type: String, default: '', trim: true },
    passwordHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deactivated'],
      default: 'active',
      index: true,
    },
    // Commission rate (%) assigned by Admin (cashier-specific; can be 0)
    commissionRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    // Google OAuth integration (Admin)
    googleId: { type: String, default: null, sparse: true },
    googleEmail: { type: String, default: null, lowercase: true, trim: true },
    googleLinkedAt: { type: Date, default: null },
    // Optional 2FA (TOTP) for Admin
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, default: null, select: false },
    // Password reset
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    // User preferences
    language: { type: String, enum: ['am', 'en', 'ar', null], default: null },
    calendar: { type: String, enum: ['auto', 'ethiopian', 'gregorian', null], default: null },
    lastLoginAt: { type: Date, default: null },
    tokenVersion: { type: Number, default: 0 }, // Increment to invalidate sessions on password/Google change
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'users' }
);

userSchema.index({ businessId: 1, email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ businessId: 1, username: 1 }, { unique: true, partialFilterExpression: { username: { $type: 'string' } } });

module.exports = mongoose.model('User', userSchema);
