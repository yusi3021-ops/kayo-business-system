const { CashSession, Payment, Refund, Expense, SupplierPayment, CommissionPayment } = require('../models');
const { getBusinessDateForTimestamp } = require('../utilities/businessDay');
const { roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');

async function computeSessionCashFigures(businessId, session) {
  const bDate = session.businessDate;

  const [cashPayments, cashRefunds, cashExpenses, cashSuppliers, cashComms] = await Promise.all([
    Payment.aggregate([
      { $match: { businessId, businessDate: bDate, method: 'cash', status: 'completed', recordedBy: session.cashierId } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    Refund.aggregate([
      { $match: { businessId, businessDate: bDate, paymentMethod: 'cash' } },
      { $group: { _id: null, total: { $sum: '$totalRefundAmount' } } },
    ]),
    Expense.aggregate([
      { $match: { businessId, businessDate: bDate, paymentMethod: 'cash', approvalStatus: 'approved', recordedBy: session.cashierId } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    SupplierPayment.aggregate([
      { $match: { businessId, businessDate: bDate, paymentMethod: 'cash', recordedBy: session.cashierId } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
    CommissionPayment.aggregate([
      { $match: { businessId, businessDate: bDate, paymentMethod: 'cash', recordedBy: session.cashierId } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]),
  ]);

  const cashSales = roundETB(cashPayments[0]?.total || 0);
  const refundsTotal = roundETB(cashRefunds[0]?.total || 0);
  const expensesTotal = roundETB(cashExpenses[0]?.total || 0);
  const supplierTotal = roundETB(cashSuppliers[0]?.total || 0);
  const commTotal = roundETB(cashComms[0]?.total || 0);
  const totalDeposits = roundETB((session.movements || []).filter((m) => m.type === 'deposit').reduce((s, m) => s + m.amount, 0));
  const totalWithdrawals = roundETB((session.movements || []).filter((m) => m.type === 'withdrawal').reduce((s, m) => s + m.amount, 0));

  const expectedCash = roundETB(
    session.openingCash + cashSales + totalDeposits - refundsTotal - expensesTotal - supplierTotal - commTotal - totalWithdrawals
  );

  return {
    cashSales,
    cashRefunds: refundsTotal,
    cashExpenses: expensesTotal,
    cashSupplierPayments: supplierTotal,
    cashCommissionPayments: commTotal,
    totalDeposits,
    totalWithdrawals,
    expectedCash,
  };
}

async function listCashSessions(req, res, next) {
  try {
    const filter = { businessId: req.businessId };
    if (req.user.role !== 'ADMIN') filter.cashierId = req.user._id;
    if (req.query.businessDate) filter.businessDate = req.query.businessDate;

    const sessions = await CashSession.find(filter).sort({ openedAt: -1 }).limit(100).lean();
    // Refresh live expected cash for open sessions
    const enriched = await Promise.all(
      sessions.map(async (s) => {
        if (s.status === 'open') {
          const live = await computeSessionCashFigures(req.businessId, s);
          return { ...s, ...live };
        }
        return s;
      })
    );
    res.json({ success: true, sessions: enriched });
  } catch (err) {
    next(err);
  }
}

async function openCashSession(req, res, next) {
  try {
    const { openingCash = 0 } = req.body;
    const openAmt = roundETB(Math.max(0, Number(openingCash) || 0));
    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    const existing = await CashSession.findOne({
      businessId: req.businessId,
      businessDate,
      cashierId: req.user._id,
      status: 'open',
    });
    if (existing) {
      return res.status(400).json({ success: false, message: 'You already have an open cash register session for today.' });
    }

    const session = await CashSession.create({
      businessId: req.businessId,
      businessDate,
      cashierId: req.user._id,
      cashierName: req.user.fullName,
      openingCash: openAmt,
      expectedCash: openAmt,
      status: 'open',
    });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'CASH_SESSION_OPENED',
      entity: 'CashSession',
      entityId: session._id,
      details: { businessDate, openingCash: openAmt },
    });

    res.status(201).json({ success: true, session });
  } catch (err) {
    next(err);
  }
}

async function addCashMovement(req, res, next) {
  try {
    const { type, amount, reason = '' } = req.body;
    if (!['deposit', 'withdrawal'].includes(type)) {
      return res.status(400).json({ success: false, message: 'Movement type must be deposit or withdrawal.' });
    }
    const amt = roundETB(Number(amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ success: false, message: 'Amount must be greater than zero.' });
    }

    const session = await CashSession.findOne({ _id: req.params.id, businessId: req.businessId, status: 'open' });
    if (!session) return res.status(404).json({ success: false, message: 'Open cash session not found.' });
    if (req.user.role !== 'ADMIN' && String(session.cashierId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    session.movements.push({ type, amount: amt, reason: String(reason).trim(), recordedBy: req.user._id });
    const live = await computeSessionCashFigures(req.businessId, session);
    Object.assign(session, live);
    await session.save();

    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
}

async function closeCashSession(req, res, next) {
  try {
    const { actualCash, closingNotes = '' } = req.body;
    const counted = roundETB(Math.max(0, Number(actualCash)));
    if (!Number.isFinite(counted)) {
      return res.status(400).json({ success: false, message: 'Actual counted cash is required.' });
    }

    const session = await CashSession.findOne({ _id: req.params.id, businessId: req.businessId, status: 'open' });
    if (!session) return res.status(404).json({ success: false, message: 'Open cash session not found.' });
    if (req.user.role !== 'ADMIN' && String(session.cashierId) !== String(req.user._id)) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }

    const calc = await computeSessionCashFigures(req.businessId, session);
    Object.assign(session, calc);
    session.actualCash = counted;
    session.difference = roundETB(counted - calc.expectedCash);
    session.closedAt = new Date();
    session.closingNotes = String(closingNotes).trim();
    session.status = req.user.role === 'ADMIN' ? 'approved' : 'closed_pending_approval';
    if (req.user.role === 'ADMIN') {
      session.approvedBy = req.user._id;
      session.approvedAt = new Date();
    }
    await session.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'CASH_SESSION_CLOSED',
      entity: 'CashSession',
      entityId: session._id,
      details: { expectedCash: session.expectedCash, actualCash: counted, difference: session.difference },
    });

    res.json({ success: true, message: 'Cash register closed.', session });
  } catch (err) {
    next(err);
  }
}

async function approveCashSession(req, res, next) {
  try {
    const { status = 'approved' } = req.body;
    const session = await CashSession.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!session) return res.status(404).json({ success: false, message: 'Cash session not found.' });
    session.status = status === 'flagged' ? 'flagged' : 'approved';
    session.approvedBy = req.user._id;
    session.approvedAt = new Date();
    await session.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'CASH_SESSION_APPROVED',
      entity: 'CashSession',
      entityId: session._id,
      details: { status: session.status, difference: session.difference },
    });

    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCashSessions,
  openCashSession,
  addCashMovement,
  closeCashSession,
  approveCashSession,
};
