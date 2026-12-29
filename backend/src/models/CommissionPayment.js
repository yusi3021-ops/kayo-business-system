const mongoose = require('mongoose');

/**
 * Monthly-only commission payout record.
 * Settling a commission reduces the accrued commission liability & cash/bank balance;
 * it NEVER deducts from net profit a second time.
 */
const commissionPaymentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cashierName: { type: String, required: true },
    earnedMonth: { type: String, required: true, index: true }, // YYYY-MM
    amount: { type: Number, required: true, min: 0.01 },
    commissionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Commission' }],
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment'],
      default: 'cash',
    },
    reference: { type: String, default: '' },
    notes: { type: String, default: '' },
    paidAt: { type: Date, default: Date.now, index: true },
    businessDate: { type: String, required: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'commission_payments' }
);

commissionPaymentSchema.index({ businessId: 1, cashierId: 1, earnedMonth: 1 });

module.exports = mongoose.model('CommissionPayment', commissionPaymentSchema);
