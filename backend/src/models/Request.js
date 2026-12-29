const mongoose = require('mongoose');

const requestSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    type: {
      type: String,
      enum: ['restock', 'damaged_report', 'stock_difference', 'problem', 'comment', 'question', 'general'],
      default: 'general',
      index: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    body: { type: String, required: true, trim: true },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal' },
    status: {
      type: String,
      enum: ['pending', 'in_review', 'approved', 'rejected', 'resolved'],
      default: 'pending',
      index: true,
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    createdByName: { type: String, required: true },
    createdByRole: { type: String, enum: ['ADMIN', 'CASHIER', 'STOCK_MANAGER'], required: true },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'requests' }
);

requestSchema.index({ businessId: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model('Request', requestSchema);
