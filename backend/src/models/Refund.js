const mongoose = require('mongoose');

const refundItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    refundAmount: { type: Number, required: true, min: 0 },
    cogsReversed: { type: Number, default: 0, min: 0 },
    commissionReversed: { type: Number, default: 0, min: 0 },
    restock: { type: Boolean, default: true },
  },
  { _id: false }
);

const refundSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true, index: true },
    receiptNumber: { type: String, required: true },
    items: { type: [refundItemSchema], required: true },
    totalRefundAmount: { type: Number, required: true, min: 0 },
    totalCogsReversed: { type: Number, default: 0, min: 0 },
    totalCommissionReversed: { type: Number, default: 0, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment'],
      default: 'cash',
    },
    reason: { type: String, required: true, trim: true },
    refundDate: { type: Date, default: Date.now, index: true },
    businessDate: { type: String, required: true, index: true },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'refunds' }
);

module.exports = mongoose.model('Refund', refundSchema);
