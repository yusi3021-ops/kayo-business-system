const mongoose = require('mongoose');

const businessSchema = new mongoose.Schema(
  {
    systemName: {
      type: String,
      required: true,
      trim: true,
      default: 'Kayo Business System',
      maxlength: 120,
    },
    tagline: {
      type: String,
      default: 'Business made simple — manage your business from one place.',
    },
    currency: {
      type: String,
      enum: ['ETB'],
      default: 'ETB',
      immutable: true, // Confirmed: ETB ONLY
    },
    timezone: {
      type: String,
      default: 'Africa/Addis_Ababa',
    },
    businessDayStart: {
      type: String,
      default: '18:00', // Default 6:00 PM Addis Ababa time, editable to ANY time incl. 00:00
      match: /^([01]\d|2[0-3]):([0-5]\d)$/,
    },
    businessDayEnd: {
      type: String,
      default: '18:00',
      match: /^([01]\d|2[0-3]):([0-5]\d)$/,
    },
    defaultLanguage: {
      type: String,
      enum: ['am', 'en', 'ar'],
      default: 'am', // Amharic default
    },
    preferredCalendar: {
      type: String,
      enum: ['auto', 'ethiopian', 'gregorian'],
      default: 'auto', // am -> ethiopian, en/ar -> gregorian
    },
    cogsMethod: {
      type: String,
      enum: ['weighted_average', 'fifo'],
      default: 'weighted_average',
    },
    unusualDiscountPercent: {
      type: Number,
      default: 15, // Triggers notification when discount > 15% of sale total
      min: 0,
      max: 100,
    },
    supplierReminderDays: {
      type: Number,
      default: 3, // Send reminder 3 days before supplier payable due date
      min: 0,
      max: 60,
    },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    logoFileId: { type: String, default: null },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'businesses' }
);

module.exports = mongoose.model('Business', businessSchema);
