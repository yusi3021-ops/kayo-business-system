const mongoose = require('mongoose');

const stockPurchaseItemSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    stockPurchaseId: { type: mongoose.Schema.Types.ObjectId, ref: 'StockPurchase', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    buyingPricePerUnit: { type: Number, required: true, min: 0 },
    additionalCostShare: { type: Number, default: 0, min: 0 },
    landedUnitCost: { type: Number, required: true, min: 0 },
    totalCost: { type: Number, required: true, min: 0 },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true, collection: 'stock_purchase_items' }
);

module.exports = mongoose.model('StockPurchaseItem', stockPurchaseItemSchema);
