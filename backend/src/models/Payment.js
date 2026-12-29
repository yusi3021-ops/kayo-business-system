const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true, index: true },
    method: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment'],
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    reference: { type: String, default: '' },
    status: { type: String, enum: ['completed', 'refunded', 'cancelled'], default: 'completed' },
    businessDate: { type: String, required: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'payments' }
);

paymentSchema.index({ businessId: 1, businessDate: 1, method: 1 });

module.exports = mongoose.model('Payment', paymentSchema);
