const mongoose = require('mongoose');

/**
 * Permanent daily closing snapshot — NEVER overwritten or erased by daily resets.
 * One unique record per (businessId, businessDate).
 */
const dailyClosingSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    businessDate: { type: String, required: true }, // YYYY-MM-DD
    windowStartUTC: { type: Date, required: true },
    windowEndUTC: { type: Date, required: true },
    configuredStartTime: { type: String, required: true }, // e.g. "18:00" or "00:00"
    configuredEndTime: { type: String, required: true },
    revenue: { type: Number, default: 0 },
    refundsTotal: { type: Number, default: 0 },
    netRevenue: { type: Number, default: 0 },
    cogs: { type: Number, default: 0 },
    grossProfit: { type: Number, default: 0 },
    operatingExpenses: { type: Number, default: 0 },
    commissionEarned: { type: Number, default: 0 },
    commissionPaid: { type: Number, default: 0 },
    commissionUnpaid: { type: Number, default: 0 },
    netProfit: { type: Number, default: 0 },
    stockPurchaseTotal: { type: Number, default: 0 },
    supplierPayablesOutstanding: { type: Number, default: 0 },
    transactionCount: { type: Number, default: 0 },
    cancelledCount: { type: Number, default: 0 },
    productsSoldCount: { type: Number, default: 0 },
    paymentBreakdown: {
      cash: { type: Number, default: 0 },
      bank_transfer: { type: Number, default: 0 },
      mobile_payment: { type: Number, default: 0 },
    },
    cashRegisterSummary: {
      openingCash: { type: Number, default: 0 },
      expectedCash: { type: Number, default: 0 },
      actualCash: { type: Number, default: 0 },
      difference: { type: Number, default: 0 },
    },
    closedByType: { type: String, enum: ['auto_cron', 'catchup', 'manual'], default: 'auto_cron' },
    closedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true, collection: 'daily_closings' }
);

dailyClosingSchema.index({ businessId: 1, businessDate: 1 }, { unique: true });

module.exports = mongoose.model('DailyClosing', dailyClosingSchema);
