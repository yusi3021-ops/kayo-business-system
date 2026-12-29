const mongoose = require('mongoose');

const cashMovementSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['deposit', 'withdrawal'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    reason: { type: String, default: '' },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const cashSessionSchema = new mongoose.Schema(
  {
    businessId: { type: mongoose.Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    businessDate: { type: String, required: true, index: true },
    cashierId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cashierName: { type: String, required: true },
    openingCash: { type: Number, required: true, min: 0 },
    openedAt: { type: Date, default: Date.now },
    movements: { type: [cashMovementSchema], default: [] },
    // Computed at closing from actual saved transactions:
    cashSales: { type: Number, default: 0 },
    cashRefunds: { type: Number, default: 0 },
    cashExpenses: { type: Number, default: 0 },
    cashSupplierPayments: { type: Number, default: 0 },
    cashCommissionPayments: { type: Number, default: 0 },
    totalDeposits: { type: Number, default: 0 },
    totalWithdrawals: { type: Number, default: 0 },
    expectedCash: { type: Number, default: 0 },
    actualCash: { type: Number, default: null },
    difference: { type: Number, default: 0 }, // actual - expected
    closedAt: { type: Date, default: null },
    closingNotes: { type: String, default: '' },
    status: {
      type: String,
      enum: ['open', 'closed_pending_approval', 'approved', 'flagged'],
      default: 'open',
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'cash_sessions' }
);

cashSessionSchema.index({ businessId: 1, businessDate: 1, cashierId: 1 });

module.exports = mongoose.model('CashSession', cashSessionSchema);
