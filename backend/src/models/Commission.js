const mongoose = require('mongoose');

/**
 * Commission record — linked to a Sale, rate frozen at time of sale.
 * Four states: earned (at sale), unpaid (accrued payable), paid (settled), reversed (refund/cancel).
 * Payouts are MONTHLY ONLY (earnedMonth YYYY-MM).
 */
const commissionSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true, index: true },
    receiptNumber: { type: String, default: '' },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cashierName: { type: String, required: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    basePrice: { type: Number, required: true, min: 0 },
    actualSellingPrice: { type: Number, required: true, min: 0 },
    additionalAmount: { type: Number, required: true, min: 0 }, // (actual - base) * qty
    commissionRate: { type: Number, required: true, min: 0 }, // Frozen rate (%)
    earnedAmount: { type: Number, required: true, min: 0 },
    paidAmount: { type: Number, default: 0, min: 0 },
    reversedAmount: { type: Number, default: 0, min: 0 },
    unpaidAmount: { type: Number, required: true, min: 0 }, // earned - paid - reversed
    status: {
      type: String,
      enum: ['unpaid', 'partially_paid', 'paid', 'reversed'],
      default: 'unpaid',
      index: true,
    },
    saleDate: { type: Date, required: true, index: true },
    businessDate: { type: String, required: true, index: true },
    earnedMonth: { type: String, required: true, index: true }, // YYYY-MM (monthly payout scope)
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'commissions' }
);

commissionSchema.index({ businessId: 1, cashierId: 1, earnedMonth: 1, status: 1 });

module.exports = mongoose.model('Commission', commissionSchema);
