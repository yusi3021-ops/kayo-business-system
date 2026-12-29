const mongoose = require('mongoose');

const productSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    productCode: { type: String, required: true, trim: true }, // Unique human-readable Product ID (e.g. PRD-0001)
    name: { type: String, required: true, trim: true, maxlength: 160, index: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    imageFileId: { type: String, default: null },
    imageUrl: { type: String, default: null },
    buyingPrice: { type: Number, required: true, min: 0 }, // Latest buying price per unit (ETB)
    weightedAvgCost: { type: Number, required: true, min: 0 }, // Running weighted-average inventory cost per unit (ETB)
    sellingPrice: { type: Number, required: true, min: 0 }, // Admin-defined BASE selling price (ETB)
    quantity: { type: Number, required: true, default: 0, min: 0 }, // NEVER negative (atomic check on decrement)
    minQuantity: { type: Number, default: 5, min: 0 }, // Low-stock alert threshold
    commissionRate: { type: Number, default: 0, min: 0, max: 100 }, // Optional product-specific rate (%)
    useProductCommissionRate: { type: Boolean, default: false }, // When true, overrides cashier default rate
    barcode: { type: String, default: '', trim: true, index: true },
    description: { type: String, default: '', trim: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'products' }
);

productSchema.index({ businessId: 1, productCode: 1 }, { unique: true });
productSchema.index({ businessId: 1, status: 1, name: 1 });
productSchema.index({ businessId: 1, quantity: 1, minQuantity: 1 });

module.exports = mongoose.model('Product', productSchema);
