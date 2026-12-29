const mongoose = require('mongoose');

const stockPurchaseSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    purchaseNumber: { type: String, required: true, trim: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supplier', default: null, index: true },
    supplierName: { type: String, default: 'General Supplier', trim: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    buyingPricePerUnit: { type: Number, required: true, min: 0 },
    merchandiseCost: { type: Number, required: true, min: 0 },
    additionalCost: { type: Number, default: 0, min: 0 },
    totalPurchaseCost: { type: Number, required: true, min: 0 },
    landedUnitCost: { type: Number, required: true, min: 0 },
    // Supplier Payable Tracking (separate from operating cash expenditure)
    paymentStatus: {
      type: String,
      enum: ['paid', 'partially_paid', 'unpaid'],
      default: 'paid',
      index: true,
    },
    paidAmount: { type: Number, default: 0, min: 0 },
    outstandingAmount: { type: Number, default: 0, min: 0 },
    dueDate: { type: Date, default: null, index: true },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment', 'credit'],
      default: 'cash',
    },
    purchaseDate: { type: Date, default: Date.now, index: true },
    businessDate: { type: String, required: true, index: true }, // YYYY-MM-DD in configured business day
    invoiceFileId: { type: String, default: null },
    notes: { type: String, default: '' },
    lastReminderSentAt: { type: Date, default: null },
    lastOverdueAlertAt: { type: Date, default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true, collection: 'stock_purchases' }
);

stockPurchaseSchema.index({ businessId: 1, purchaseNumber: 1 }, { unique: true });
stockPurchaseSchema.index({ businessId: 1, businessDate: 1 });
stockPurchaseSchema.index({ businessId: 1, paymentStatus: 1, dueDate: 1 });

module.exports = mongoose.model('StockPurchase', stockPurchaseSchema);
