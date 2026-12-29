const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExpenseCategory', required: true, index: true },
    categoryName: { type: String, required: true },
    amount: { type: Number, required: true, min: 0.01 },
    description: { type: String, default: '', trim: true },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'mobile_payment'],
      default: 'cash',
      index: true,
    },
    receiptFileId: { type: String, default: null },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
    expenseDate: { type: Date, default: Date.now, index: true },
    businessDate: { type: String, required: true, index: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recordedByRole: { type: String, enum: ['ADMIN', 'CASHIER', 'STOCK_MANAGER'], required: true },
  },
  { timestamps: true, collection: 'expenses' }
);

expenseSchema.index({ businessId: 1, businessDate: 1, approvalStatus: 1 });
expenseSchema.index({ businessId: 1, recordedBy: 1, businessDate: 1 });

module.exports = mongoose.model('Expense', expenseSchema);
