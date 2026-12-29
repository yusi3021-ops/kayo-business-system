const mongoose = require('mongoose');

const supplierPaymentSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    stockPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockPurchase', required: true, index: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null, index: true },
    supplierName: { type: String, default: '' },
    amount: { type: Number, required: true, min: 0.01 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment'],
      required: true,
    },
    reference: { type: String, default: '' },
    notes: { type: String, default: '' },
    paidAt: { type: Date, default: Date.now, index: true },
    businessDate: { type: String, required: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'supplier_payments' }
);

module.exports = mongoose.model('SupplierPayment', supplierPaymentSchema);
