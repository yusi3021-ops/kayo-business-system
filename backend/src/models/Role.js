const mongoose = require('mongoose');

const roleSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    code: { type: String, enum: ['ADMIN', 'CASHIER', 'STOCK_MANAGER'], required: true },
    name: { type: String, required: true },
    description: { type: String, default: '' },
    isOptional: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'roles' }
);

roleSchema.index({ businessId: 1, code: 1 }, { unique: true });

module.exports = mongoose.model('Role', roleSchema);
