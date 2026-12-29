const mongoose = require('mongoose');

/**
 * Append-only inventory movement ledger. NEVER updated or deleted.
 */
const inventoryMovementSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, required: true },
    type: {
      type: String,
      enum: ['purchase', 'sale', 'refund_restock', 'damage', 'missing', 'adjustment_in', 'adjustment_out', 'opening'],
      required: true,
      index: true,
    },
    quantityDelta: { type: Number, required: true }, // positive for in, negative for out
    quantityBefore: { type: Number, required: true, min: 0 },
    quantityAfter: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    totalCostValue: { type: Number, default: 0 },
    referenceModel: { type: String, default: '' }, // StockPurchase | Sale | Refund | Manual
    referenceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    reason: { type: String, default: '' },
    businessDate: { type: String, required: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true, collection: 'inventory_movements' }
);

inventoryMovementSchema.index({ businessId: 1, productId: 1, createdAt: -1 });
inventoryMovementSchema.index({ businessId: 1, businessDate: 1 });

module.exports = mongoose.model('InventoryMovement', inventoryMovementSchema);
