const mongoose = require('mongoose');

/**
 * Normalized sale_items collection for fast product performance aggregations.
 * Always written together with the embedded Sale.items inside the same transaction.
 */
const saleItemSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    saleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sale', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    basePrice: { type: Number, required: true, min: 0 },
    actualSellingPrice: { type: Number, required: true, min: 0 },
    commissionRate: { type: Number, default: 0, min: 0 },
    commissionTotal: { type: Number, default: 0, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    lineNetTotal: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, required: true, min: 0 },
    cogsTotal: { type: Number, required: true, min: 0 },
    refundedQuantity: { type: Number, default: 0, min: 0 },
    saleDate: { type: Date, required: true, index: true },
    businessDate: { type: String, required: true, index: true },
    status: { type: String, enum: ['completed', 'partially_refunded', 'refunded', 'cancelled'], default: 'completed' },
  },
  { timestamps: true, collection: 'sale_items' }
);

saleItemSchema.index({ businessId: 1, productId: 1, businessDate: 1 });

module.exports = mongoose.model('SaleItem', saleItemSchema);
