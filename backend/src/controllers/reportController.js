const {
  Sale,
  Expense,
  Commission,
  CommissionPayment,
  StockPurchase,
  Product,
  InventoryMovement,
  CashSession,
} = require('../models');
const { getPeriodBounds, addDaysToYMD } = require('../utilities/businessDay');
const { calculateProfitSummary, roundETB } = require('../utilities/accounting');
const { streamReportPDF, streamReportExcel } = require('../utilities/export');

async function buildFinancialReportData(business, { period = 'monthly', date, startDate, endDate }) {
  const bounds = getPeriodBounds({
    period,
    date,
    startDate,
    endDate,
    startTime: business.businessDayStart,
    endTime: business.businessDayEnd,
  });
  const dateFilter = { $gte: bounds.startBusinessDate, $lte: bounds.endBusinessDate };

  const [sales, expenses, commissions, commPayments, purchases, movements, cashSessions] = await Promise.all([
    Sale.find({ businessId: business._id, businessDate: dateFilter }).sort({ saleDate: -1 }).lean(),
    Expense.find({ businessId: business._id, businessDate: dateFilter, approvalStatus: 'approved' }).lean(),
    Commission.find({ businessId: business._id, businessDate: dateFilter }).lean(),
    CommissionPayment.find({ businessId: business._id, businessDate: dateFilter }).lean(),
    StockPurchase.find({ businessId: business._id, businessDate: dateFilter }).lean(),
    InventoryMovement.find({ businessId: business._id, businessDate: dateFilter }).lean(),
    CashSession.find({ businessId: business._id, businessDate: dateFilter }).lean(),
  ]);

  const activeSales = sales.filter((s) => s.status !== 'cancelled');
  const cancelledSales = sales.filter((s) => s.status === 'cancelled');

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

  const profit = calculateProfitSummary({ netSales: netRevenue, cogs: netCogs, operatingExpenses, commissionEarned });
  const stockPurchaseTotal = roundETB(purchases.reduce((s, x) => s + x.totalPurchaseCost, 0));
  const outstandingPayables = roundETB(purchases.reduce((s, x) => s + x.outstandingAmount, 0));

  const productsSold = activeSales.reduce(
    (sum, s) => sum + (s.items || []).reduce((is, it) => is + Math.max(0, it.quantity - (it.refundedQuantity || 0)), 0),
    0
  );

  // Payment breakdown
  const paymentBreakdown = { cash: 0, bank_transfer: 0, mobile_payment: 0 };
  for (const s of activeSales) {
    const sp = s.splitBreakdown || {};
    paymentBreakdown.cash = roundETB(paymentBreakdown.cash + (sp.cash || 0));
    paymentBreakdown.bank_transfer = roundETB(paymentBreakdown.bank_transfer + (sp.bank_transfer || 0));
    paymentBreakdown.mobile_payment = roundETB(paymentBreakdown.mobile_payment + (sp.mobile_payment || 0));
  }

  // Expense category breakdown
  const expCatMap = new Map();
  for (const e of expenses) {
    expCatMap.set(e.categoryName, roundETB((expCatMap.get(e.categoryName) || 0) + e.amount));
  }

  // Cashier breakdown
  const cashierMap = new Map();
  for (const s of activeSales) {
    const prev = cashierMap.get(s.cashierName) || { cashierName: s.cashierName, transactions: 0, revenue: 0, commission: 0 };
    prev.transactions += 1;
    prev.revenue = roundETB(prev.revenue + Math.max(0, s.totalAmount - (s.refundedAmount || 0)));
    prev.commission = roundETB(prev.commission + Math.max(0, s.totalCommission - (s.refundedCommission || 0)));
    cashierMap.set(s.cashierName, prev);
  }

  return {
    bounds,
    summary: {
      grossRevenue,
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
      outstandingPayables,
      productsSold,
      transactionCount: activeSales.length,
      cancelledCount: cancelledSales.length,
      adjustmentsCount: movements.filter((m) => ['damage', 'missing', 'adjustment_in', 'adjustment_out'].includes(m.type)).length,
      openingCash: roundETB(cashSessions.reduce((s, c) => s + c.openingCash, 0)),
      closingCash: roundETB(cashSessions.reduce((s, c) => s + (c.actualCash ?? c.expectedCash), 0)),
    },
    paymentBreakdown,
    expenseByCategory: Array.from(expCatMap.entries()).map(([category, amount]) => ({ category, amount })),
    cashierBreakdown: Array.from(cashierMap.values()),
    sales: activeSales.slice(0, 200),
  };
}

async function getFinancialReport(req, res, next) {
  try {
    const data = await buildFinancialReportData(req.business, req.query);

    // Month-over-month comparison when period === 'monthly'
    if (req.query.period === 'monthly') {
      const prevAnchor = addDaysToYMD(`${data.bounds.startBusinessDate.slice(0, 7)}-01`, -1);
      const prev = await buildFinancialReportData(req.business, { period: 'monthly', date: prevAnchor });
      const pct = (curr, prior) => (prior > 0 ? roundETB(((curr - prior) / prior) * 100) : curr > 0 ? 100 : 0);
      data.comparison = {
        previousPeriod: prev.bounds,
        previousSummary: prev.summary,
        revenueGrowthPct: pct(data.summary.netRevenue, prev.summary.netRevenue),
        expenseGrowthPct: pct(data.summary.operatingExpenses, prev.summary.operatingExpenses),
        profitGrowthPct: pct(data.summary.netProfit, prev.summary.netProfit),
      };
    }

    res.json({ success: true, report: data });
  } catch (err) {
    next(err);
  }
}

async function getProductPerformanceReport(req, res, next) {
  try {
    const { period = 'monthly', date, startDate, endDate } = req.query;
    const bounds = getPeriodBounds({
      period,
      date,
      startDate,
      endDate,
      startTime: req.business.businessDayStart,
      endTime: req.business.businessDayEnd,
    });
    const dateFilter = { $gte: bounds.startBusinessDate, $lte: bounds.endBusinessDate };

    const [products, sales, purchases, movements, commissions] = await Promise.all([
      Product.find({ businessId: req.businessId }).populate('categoryId', 'name').lean(),
      Sale.find({ businessId: req.businessId, businessDate: dateFilter, status: { $ne: 'cancelled' } }).lean(),
      StockPurchase.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
      InventoryMovement.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
      Commission.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
    ]);

    const map = new Map(
      products.map((p) => [
        String(p._id),
        {
          productId: p._id,
          productCode: p.productCode,
          name: p.name,
          categoryName: p.categoryId?.name || '',
          imageUrl: p.imageFileId ? `/api/files/${p.imageFileId}` : null,
          currentStock: p.quantity,
          totalPurchased: 0,
          totalSold: 0,
          returnedQuantity: 0,
          damagedQuantity: 0,
          revenue: 0,
          cogs: 0,
          grossProfit: 0,
          commissionEarned: 0,
          commissionPaid: 0,
        },
      ])
    );

    for (const pur of purchases) {
      const e = map.get(String(pur.productId));
      if (e) e.totalPurchased += pur.quantity;
    }
    for (const s of sales) {
      for (const it of s.items || []) {
        const e = map.get(String(it.productId));
        if (e) {
          const refQty = it.refundedQuantity || 0;
          const netQty = Math.max(0, it.quantity - refQty);
          const ratio = it.quantity > 0 ? netQty / it.quantity : 0;
          e.totalSold += netQty;
          e.returnedQuantity += refQty;
          e.revenue = roundETB(e.revenue + it.lineNetTotal * ratio);
          e.cogs = roundETB(e.cogs + it.cogsTotal * ratio);
        }
      }
    }
    for (const m of movements) {
      if (m.type === 'damage' || m.type === 'missing') {
        const e = map.get(String(m.productId));
        if (e) e.damagedQuantity += Math.abs(m.quantityDelta);
      }
    }
    for (const c of commissions) {
      const e = map.get(String(c.productId));
      if (e) {
        e.commissionEarned = roundETB(e.commissionEarned + Math.max(0, c.earnedAmount - c.reversedAmount));
        e.commissionPaid = roundETB(e.commissionPaid + c.paidAmount);
      }
    }

    const items = Array.from(map.values())
      .map((r) => ({ ...r, grossProfit: roundETB(r.revenue - r.cogs) }))
      .sort((a, b) => b.revenue - a.revenue);

    res.json({ success: true, bounds, products: items });
  } catch (err) {
    next(err);
  }
}

async function exportReport(req, res, next) {
  try {
    const { format = 'pdf', period = 'monthly', date, startDate, endDate } = req.query;
    const data = await buildFinancialReportData(req.business, { period, date, startDate, endDate });
    const periodLabel = `${data.bounds.startBusinessDate} to ${data.bounds.endBusinessDate}`;
    const s = data.summary;

    const payload = {
      systemName: req.business.systemName,
      title: `Financial Report (${period.toUpperCase()})`,
      periodLabel,
      summaryRows: [
        { label: 'Net Revenue', value: s.netRevenue, isCurrency: true },
        { label: 'Refunds', value: s.refundsTotal, isCurrency: true },
        { label: 'COGS', value: s.cogs, isCurrency: true },
        { label: 'Gross Profit', value: s.grossProfit, isCurrency: true },
        { label: 'Operating Expenses', value: s.operatingExpenses, isCurrency: true },
        { label: 'Commission Earned', value: s.commissionEarned, isCurrency: true },
        { label: 'Commission Paid', value: s.commissionPaid, isCurrency: true },
        { label: 'Commission Unpaid', value: s.commissionUnpaid, isCurrency: true },
        { label: 'Net Profit', value: s.netProfit, isCurrency: true },
        { label: 'Stock Purchases', value: s.stockPurchaseTotal, isCurrency: true },
        { label: 'Supplier Payables', value: s.outstandingPayables, isCurrency: true },
        { label: 'Transactions', value: s.transactionCount, isCurrency: false },
        { label: 'Products Sold', value: s.productsSold, isCurrency: false },
      ],
      tableTitle: 'Sales Transactions',
      columns: [
        { key: 'receiptNumber', label: 'Receipt', width: 20 },
        { key: 'businessDate', label: 'Business Date', width: 14 },
        { key: 'cashierName', label: 'Cashier', width: 18 },
        { key: 'paymentMethod', label: 'Method', width: 15 },
        { key: 'totalAmount', label: 'Total', isCurrency: true, width: 16 },
        { key: 'totalCommission', label: 'Commission', isCurrency: true, width: 15 },
      ],
      rows: data.sales,
    };

    if (format === 'excel' || format === 'xlsx') {
      await streamReportExcel(res, payload);
    } else {
      streamReportPDF(res, payload);
    }
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getFinancialReport,
  getProductPerformanceReport,
  exportReport,
};
