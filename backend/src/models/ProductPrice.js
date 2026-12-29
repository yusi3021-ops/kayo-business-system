const mongoose = require('mongoose');

/**
 * Immutable historical record of buying price changes, selling price changes,
 * and FIFO inventory cost lots (each stock purchase creates a 'purchase_lot' entry).
 */
const productPriceSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    type: {
      type: String,
      enum: ['initial', 'purchase_lot', 'buying_price_change', 'selling_price_change', 'commission_change'],
      required: true,
    },
    buyingPrice: { type: Number, default: 0 },
    landedUnitCost: { type: Number, default: 0 },
    sellingPrice: { type: Number, default: 0 },
    commissionRate: { type: Number, default: 0 },
    // For FIFO cost tracking on purchase_lot records
    originalLotQty: { type: Number, default: 0 },
    remainingLotQty: { type: Number, default: 0 },
    stockPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockPurchase', default: null },
    note: { type: String, default: '' },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'product_prices' }
);

productPriceSchema.index({ businessId: 1, productId: 1, createdAt: 1 });
productPriceSchema.index({ businessId: 1, productId: 1, type: 1, remainingLotQty: 1 });

module.exports = mongoose.model('ProductPrice', productPriceSchema);
