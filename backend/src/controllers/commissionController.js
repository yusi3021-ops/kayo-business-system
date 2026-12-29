const { Commission, CommissionPayment, User } = require('../models');
const { runInTransaction } = require('../config/db');
const { getBusinessDateForTimestamp, getMonthKey } = require('../utilities/businessDay');
const { roundETB, isValidMonthlyPayoutDate } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');

async function listCommissions(req, res, next) {
  try {
    const { cashierId, month, status } = req.query;
    const isAdmin = req.user.role === 'ADMIN';

    if (!isAdmin && !req.hasPermission('commission.amount.view') && !req.hasPermission('commission.rate.view')) {
      return res.status(403).json({ success: false, message: 'Forbidden: you do not have permission to view commissions.' });
    }

    const filter = { businessId: req.businessId };
    if (!isAdmin) filter.cashierId = req.user._id;
    else if (cashierId) filter.cashierId = cashierId;

    if (month && /^\d{4}-\d{2}$/.test(month)) filter.earnedMonth = month;
    if (status && ['unpaid', 'partially_paid', 'paid', 'reversed'].includes(status)) filter.status = status;

    const commissions = await Commission.find(filter).sort({ saleDate: -1 }).limit(500).lean();
    const showMoney = isAdmin || req.hasPermission('commission.amount.view');
    const showRate = isAdmin || req.hasPermission('commission.rate.view');

    const totalEarned = showMoney ? roundETB(commissions.reduce((s, c) => s + c.earnedAmount, 0)) : undefined;
    const totalReversed = showMoney ? roundETB(commissions.reduce((s, c) => s + c.reversedAmount, 0)) : undefined;
    const totalPaid = showMoney ? roundETB(commissions.reduce((s, c) => s + c.paidAmount, 0)) : undefined;
    const totalUnpaid = showMoney ? roundETB(commissions.reduce((s, c) => s + c.unpaidAmount, 0)) : undefined;

    // Group by cashier & month for payout readiness
    const byCashierMap = new Map();
    if (showMoney) {
      for (const c of commissions) {
        const key = `${c.cashierId}_${c.earnedMonth}`;
        const prev = byCashierMap.get(key) || {
          cashierId: c.cashierId,
          cashierName: c.cashierName,
          earnedMonth: c.earnedMonth,
          earnedAmount: 0,
          paidAmount: 0,
          reversedAmount: 0,
          unpaidAmount: 0,
          salesCount: 0,
        };
        prev.earnedAmount = roundETB(prev.earnedAmount + c.earnedAmount);
        prev.paidAmount = roundETB(prev.paidAmount + c.paidAmount);
        prev.reversedAmount = roundETB(prev.reversedAmount + c.reversedAmount);
        prev.unpaidAmount = roundETB(prev.unpaidAmount + c.unpaidAmount);
        prev.salesCount += 1;
        byCashierMap.set(key, prev);
      }
    }

    const sanitized = commissions.map((c) => {
      const out = { ...c };
      if (!showMoney) {
        delete out.earnedAmount;
        delete out.paidAmount;
        delete out.reversedAmount;
        delete out.unpaidAmount;
        delete out.additionalAmount;
      }
      if (!showRate) {
        delete out.commissionRate;
      }
      return out;
    });

    res.json({
      success: true,
      summary: showMoney
        ? {
            totalEarned,
            totalReversed,
            totalPaid,
            totalUnpaid,
            currentRate: req.user.role === 'CASHIER' && showRate ? req.user.commissionRate : undefined,
          }
        : { currentRate: showRate ? req.user.commissionRate : undefined },
      byCashierMonth: Array.from(byCashierMap.values()),
      commissions: sanitized,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Record MONTHLY-ONLY commission payout (ADMIN only).
 * Hard rule:
 * "commission payouts are MONTHLY ONLY. Commissions may be paid ONLY up to the end of
 *  the month in which they were earned. No daily, weekly, or threshold-based payouts."
 * Paying commission settles the accrued liability and cash/bank balance;
 * it NEVER deducts from net profit a second time.
 */
async function payMonthlyCommission(req, res, next) {
  try {
    const { cashierId, earnedMonth, amount, paymentMethod = 'cash', reference = '', notes = '' } = req.body;
    if (!cashierId || !earnedMonth || !/^\d{4}-\d{2}$/.test(earnedMonth)) {
      return res.status(400).json({ success: false, message: 'Cashier and earnedMonth (YYYY-MM) are required.' });
    }

    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);
    const currentMonth = getMonthKey(businessDate);

    // Enforce monthly-only payout scope: only commissions from the specified single month may be settled together.
    // Cannot pay future months, and payout is strictly tied to earnedMonth.
    if (!isValidMonthlyPayoutDate({ earnedMonth, payoutMonth: earnedMonth }) || earnedMonth > currentMonth) {
      return res.status(400).json({
        success: false,
        message: `Invalid payout month (${earnedMonth}). Commissions can only be paid monthly for earned month up to ${currentMonth}.`,
      });
    }

    const cashier = await User.findOne({ _id: cashierId, businessId: req.businessId, role: 'CASHIER' });
    if (!cashier) return res.status(404).json({ success: false, message: 'Cashier not found.' });

    const payReqAmount = typeof amount !== 'undefined' && Number(amount) > 0 ? roundETB(Number(amount)) : null;

    const result = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const unpaidDocs = await Commission.find(
        {
          businessId: req.businessId,
          cashierId: cashier._id,
          earnedMonth,
          unpaidAmount: { $gt: 0 },
          status: { $in: ['unpaid', 'partially_paid'] },
        },
        null,
        qOpt
      ).sort({ saleDate: 1 });

      if (unpaidDocs.length === 0) {
        throw Object.assign(new Error(`No unpaid commissions found for ${cashier.fullName} in ${earnedMonth}.`), { statusCode: 400 });
      }

      const maxPayable = roundETB(unpaidDocs.reduce((s, d) => s + d.unpaidAmount, 0));
      const targetAmount = payReqAmount !== null ? payReqAmount : maxPayable;
      if (targetAmount > maxPayable + 0.01) {
        throw Object.assign(new Error(`Amount exceeds unpaid balance (${maxPayable} ETB) for ${earnedMonth}.`), { statusCode: 400 });
      }

      let remaining = targetAmount;
      const settledIds = [];
      for (const c of unpaidDocs) {
        if (remaining <= 0) break;
        const payHere = roundETB(Math.min(c.unpaidAmount, remaining));
        c.paidAmount = roundETB(c.paidAmount + payHere);
        c.unpaidAmount = roundETB(Math.max(0, c.earnedAmount - c.paidAmount - c.reversedAmount));
        c.status = c.unpaidAmount <= 0 ? 'paid' : 'partially_paid';
        await c.save(qOpt);
        settledIds.push(c._id);
        remaining = roundETB(remaining - payHere);
      }

      const [payment] = await CommissionPayment.create(
        [
          {
            businessId: req.businessId,
            cashierId: cashier._id,
            cashierName: cashier.fullName,
            earnedMonth,
            amount: targetAmount,
            commissionIds: settledIds,
            paymentMethod,
            reference: String(reference).trim(),
            notes: String(notes).trim() || `Monthly commission payout for ${earnedMonth}`,
            paidAt: new Date(),
            businessDate,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      await logAudit({
        businessId: req.businessId,
        req,
        action: 'COMMISSION_PAID_MONTHLY',
        entity: 'CommissionPayment',
        entityId: payment._id,
        details: { cashier: cashier.fullName, earnedMonth, amount: targetAmount, paymentMethod },
        session,
      });

      return payment;
    });

    res.status(201).json({
      success: true,
      message: `Monthly commission payout (${result.amount} ETB) recorded for ${cashier.fullName} — ${earnedMonth}.`,
      payment: result,
    });
  } catch (err) {
    next(err);
  }
}

async function listCommissionPayments(req, res, next) {
  try {
    const isAdmin = req.user.role === 'ADMIN';
    if (!isAdmin && !req.hasPermission('commission.amount.view')) {
      return res.status(403).json({ success: false, message: 'Forbidden.' });
    }
    const filter = { businessId: req.businessId };
    if (!isAdmin) filter.cashierId = req.user._id;
    else if (req.query.cashierId) filter.cashierId = req.query.cashierId;

    const payments = await CommissionPayment.find(filter).sort({ paidAt: -1 }).populate('recordedBy', 'fullName').lean();
    res.json({ success: true, payments });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCommissions,
  payMonthlyCommission,
  listCommissionPayments,
};
