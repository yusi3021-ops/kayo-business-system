const {
  Business,
  DailyClosing,
  Sale,
  Expense,
  Commission,
  CommissionPayment,
  StockPurchase,
  Payment,
  CashSession,
} = require('../models');
const { getBusinessDayBounds, getBusinessDateForTimestamp, addDaysToYMD } = require('../utilities/businessDay');
const { calculateProfitSummary, roundETB } = require('../utilities/accounting');
const { createNotification } = require('../utilities/notifications');
const { logAudit } = require('../utilities/audit');

/**
 * Generates and permanently saves a DailyClosing snapshot for (business, businessDate).
 * Idempotent: if already closed, returns existing snapshot without duplicating!
 */
async function generateDailyClosing(business, businessDate, closedByType = 'auto_cron', closedByUserId = null) {
  const existing = await DailyClosing.findOne({ businessId: business._id, businessDate });
  if (existing) return existing;

  const bounds = getBusinessDayBounds(businessDate, business.businessDayStart, business.businessDayEnd);

  const [sales, expenses, commissions, commPayments, purchases, payments, cashSessions] = await Promise.all([
    Sale.find({ businessId: business._id, businessDate }).lean(),
    Expense.find({ businessId: business._id, businessDate, approvalStatus: 'approved' }).lean(),
    Commission.find({ businessId: business._id, businessDate }).lean(),
    CommissionPayment.find({ businessId: business._id, businessDate }).lean(),
    StockPurchase.find({ businessId: business._id, businessDate }).lean(),
    Payment.find({ businessId: business._id, businessDate, status: 'completed' }).lean(),
    CashSession.find({ businessId: business._id, businessDate }).lean(),
  ]);

  const activeSales = sales.filter((s) => s.status !== 'cancelled');
  const cancelledCount = sales.filter((s) => s.status === 'cancelled').length;

  const grossRevenue = roundETB(activeSales.reduce((s, x) => s + x.totalAmount, 0));
  const refundsTotal = roundETB(activeSales.reduce((s, x) => s + (x.refundedAmount || 0), 0));
  const netRevenue = roundETB(Math.max(0, grossRevenue - refundsTotal));

  const grossCogs = roundETB(activeSales.reduce((s, x) => s + x.totalCogs, 0));
  const refundedCogs = roundETB(activeSales.reduce((s, x) => s + (x.refundedCogs || 0), 0));
  const netCogs = roundETB(Math.max(0, grossCogs - refundedCogs));

  const operatingExpenses = roundETB(expenses.reduce((s, x) => s + x.amount, 0));
  const commissionEarned = roundETB(commissions.reduce((s, x) => s + Math.max(0, x.earnedAmount - x.reversedAmount), 0));
  const commissionPaid = roundETB(commPayments.reduce((s, x) => s + x.amount, 0));
  const commissionUnpaid = roundETB(commissions.reduce((s, x) => s + x.unpaidAmount, 0));

  const profit = calculateProfitSummary({
    netSales: netRevenue,
    cogs: netCogs,
    operatingExpenses,
    commissionEarned,
  });

  const stockPurchaseTotal = roundETB(purchases.reduce((s, x) => s + x.totalPurchaseCost, 0));
  const supplierPayablesOutstanding = roundETB(
    await StockPurchase.aggregate([
      { $match: { businessId: business._id, paymentStatus: { $in: ['unpaid', 'partially_paid'] } } },
      { $group: { _id: null, total: { $sum: '$outstandingAmount' } } },
    ]).then((r) => r[0]?.total || 0)
  );

  const productsSoldCount = activeSales.reduce(
    (sum, s) => sum + (s.items || []).reduce((is, it) => is + (it.quantity - (it.refundedQuantity || 0)), 0),
    0
  );

  const paymentBreakdown = { cash: 0, bank_transfer: 0, mobile_payment: 0 };
  for (const p of payments) {
    if (paymentBreakdown[p.method] !== undefined) {
      paymentBreakdown[p.method] = roundETB(paymentBreakdown[p.method] + p.amount);
    }
  }

  const cashRegisterSummary = {
    openingCash: roundETB(cashSessions.reduce((s, c) => s + c.openingCash, 0)),
    expectedCash: roundETB(cashSessions.reduce((s, c) => s + c.expectedCash, 0)),
    actualCash: roundETB(cashSessions.reduce((s, c) => s + (c.actualCash ?? c.expectedCash), 0)),
    difference: roundETB(cashSessions.reduce((s, c) => s + (c.difference || 0), 0)),
  };

  const closing = await DailyClosing.create({
    businessId: business._id,
    businessDate,
    windowStartUTC: bounds.start,
    windowEndUTC: bounds.end,
    configuredStartTime: business.businessDayStart,
    configuredEndTime: business.businessDayEnd,
    revenue: grossRevenue,
    refundsTotal,
    netRevenue,
    cogs: netCogs,
    grossProfit: profit.grossProfit,
    operatingExpenses,
    commissionEarned,
    commissionPaid,
    commissionUnpaid,
    netProfit: profit.netProfit,
    stockPurchaseTotal,
    supplierPayablesOutstanding,
    transactionCount: activeSales.length,
    cancelledCount,
    productsSoldCount,
    paymentBreakdown,
    cashRegisterSummary,
    closedByType,
    closedByUserId,
    closedAt: new Date(),
  });

  await createNotification({
    businessId: business._id,
    recipientRole: 'ADMIN',
    type: 'daily_closing',
    severity: 'info',
    title: `Daily Closing Saved (${businessDate})`,
    message: `Net Revenue: ${netRevenue.toLocaleString()} ETB | Gross Profit: ${profit.grossProfit.toLocaleString()} ETB | Net Profit: ${profit.netProfit.toLocaleString()} ETB`,
    referenceModel: 'DailyClosing',
    referenceId: closing._id,
  });

  return closing;
}

/**
 * Catch-up job: checks if previous business day(s) ended and were missed due to downtime.
 * Safe and idempotent — never duplicates records!
 */
async function runScheduledClosingCatchup() {
  const businesses = await Business.find({ status: 'active' }).lean();
  const now = new Date();
  for (const biz of businesses) {
    const currentBDate = getBusinessDateForTimestamp(now, biz.businessDayStart);
    const yesterdayBDate = addDaysToYMD(currentBDate, -1);
    const bounds = getBusinessDayBounds(yesterdayBDate, biz.businessDayStart, biz.businessDayEnd);
    if (now >= bounds.end) {
      await generateDailyClosing(biz, yesterdayBDate, 'auto_cron', null);
    }
  }
}

async function listDailyClosings(req, res, next) {
  try {
    const closings = await DailyClosing.find({ businessId: req.businessId })
      .sort({ businessDate: -1 })
      .limit(180)
      .lean();
    res.json({ success: true, closings });
  } catch (err) {
    next(err);
  }
}

async function triggerManualClosing(req, res, next) {
  try {
    const { businessDate } = req.body;
    const targetDate = businessDate || addDaysToYMD(getBusinessDateForTimestamp(new Date(), req.business.businessDayStart), -1);

    const existing = await DailyClosing.findOne({ businessId: req.businessId, businessDate: targetDate });
    if (existing) {
      return res.json({ success: true, alreadyClosed: true, message: `Business day ${targetDate} is already permanently closed.`, closing: existing });
    }

    const closing = await generateDailyClosing(req.business, targetDate, 'manual', req.user._id);
    await logAudit({
      businessId: req.businessId,
      req,
      action: 'DAILY_CLOSING_CREATED',
      entity: 'DailyClosing',
      entityId: closing._id,
      details: { businessDate: targetDate, netRevenue: closing.netRevenue, netProfit: closing.netProfit },
    });

    res.status(201).json({ success: true, message: `Daily closing saved for ${targetDate}.`, closing });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  generateDailyClosing,
  runScheduledClosingCatchup,
  listDailyClosings,
  triggerManualClosing,
};
