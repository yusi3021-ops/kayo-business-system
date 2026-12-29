const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    recipientRole: { type: String, enum: ['ADMIN', 'CASHIER', 'STOCK_MANAGER', 'ALL'], default: 'ADMIN' },
    recipientUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    type: {
      type: String,
      enum: [
        'low_stock',
        'out_of_stock',
        'unusual_discount',
        'cancelled_transaction',
        'pending_request',
        'unpaid_commission',
        'stock_adjustment',
        'supplier_due_soon',
        'supplier_overdue',
        'daily_closing',
        'expense_pending',
        'system',
      ],
      required: true,
      index: true,
    },
    severity: { type: String, enum: ['info', 'warning', 'danger', 'success'], default: 'info' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    referenceModel: { type: String, default: '' },
    referenceId: { type: mongoose.Schema.Types.ObjectId, default: null },
    isRead: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'notifications' }
);

notificationSchema.index({ businessId: 1, recipientRole: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
