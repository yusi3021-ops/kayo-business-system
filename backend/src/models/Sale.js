const mongoose = require('mongoose');

const embeddedSaleItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productCode: { type: String, default: '' },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    basePrice: { type: Number, required: true, min: 0 }, // Admin base selling price AT TIME OF SALE
    actualSellingPrice: { type: Number, required: true, min: 0 }, // Price charged per unit
    additionalAmountPerUnit: { type: Number, default: 0, min: 0 },
    additionalAmountTotal: { type: Number, default: 0, min: 0 },
    commissionRate: { type: Number, default: 0, min: 0 }, // Locked historical rate (%)
    commissionPerUnit: { type: Number, default: 0, min: 0 },
    commissionTotal: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    lineGrossTotal: { type: Number, required: true, min: 0 },
    lineNetTotal: { type: Number, required: true, min: 0 },
    // Snapshot COGS per unit (from weighted-average or FIFO at time of sale)
    unitCost: { type: Number, required: true, min: 0 },
    cogsTotal: { type: Number, required: true, min: 0 },
    refundedQuantity: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    receiptNumber: { type: String, required: true, trim: true },
    // Idempotency key for safe offline sync (prevents duplicate sales on reconnect)
    idempotencyKey: { type: String, default: null, sparse: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cashierName: { type: String, required: true },
    customerName: { type: String, default: 'Walk-in Customer', trim: true },
    customerPhone: { type: String, default: '', trim: true },
    items: { type: [embeddedSaleItemSchema], required: true, validate: [(v) => v.length > 0, 'Sale must contain items'] },
    subtotalBase: { type: Number, required: true, min: 0 },
    subtotalActual: { type: Number, required: true, min: 0 },
    totalAdditionalAmount: { type: Number, default: 0, min: 0 },
    totalDiscount: { type: Number, default: 0, min: 0 },
    additionalCharges: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 }, // Net revenue charged (after discount + additional charges)
    totalCogs: { type: Number, required: true, min: 0 },
    totalCommission: { type: Number, default: 0, min: 0 },
    refundedAmount: { type: Number, default: 0, min: 0 },
    refundedCogs: { type: Number, default: 0, min: 0 },
    refundedCommission: { type: Number, default: 0, min: 0 },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment', 'split'],
      required: true,
      index: true,
    },
    splitBreakdown: {
      cash: { type: Number, default: 0 },
      bank_transfer: { type: Number, default: 0 },
      mobile_payment: { type: Number, default: 0 },
    },
    amountReceived: { type: Number, required: true, min: 0 },
    changeGiven: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['completed', 'partially_refunded', 'refunded', 'cancelled'],
      default: 'completed',
      index: true,
    },
    syncedFromOffline: { type: Boolean, default: false },
    offlineCreatedAt: { type: Date, default: null },
    saleDate: { type: Date, default: Date.now, index: true }, // ISO 8601 UTC
    businessDate: { type: String, required: true, index: true }, // YYYY-MM-DD in Addis Ababa configured business day
    earnedMonth: { type: String, required: true, index: true }, // YYYY-MM for monthly commission payout rules
    notes: { type: String, default: '' },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancelReason: { type: String, default: '' },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'sales' }
);

saleSchema.index({ businessId: 1, receiptNumber: 1 }, { unique: true });
saleSchema.index({ businessId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
saleSchema.index({ businessId: 1, saleDate: -1 });
saleSchema.index({ businessId: 1, businessDate: 1, status: 1 });
saleSchema.index({ businessId: 1, cashierId: 1, businessDate: 1 });

module.exports = mongoose.model('Sale', saleSchema);
