const {
  Sale,
  SaleItem,
  Expense,
  Commission,
  CommissionPayment,
  StockPurchase,
  Product,
  User,
  Payment,
  InventoryMovement,
  Notification,
  Request,
} = require('../models');
const { getPeriodBounds, getBusinessDateForTimestamp, listBusinessDates } = require('../utilities/businessDay');
const { calculateProfitSummary, roundETB } = require('../utilities/accounting');

/**
 * Full Admin Dashboard (Daily / Weekly / Monthly / Yearly / Custom).
 * Every single metric computed strictly from actual saved MongoDB transactions.
 */
async function getAdminDashboard(req, res, next) {
  try {
    const { period = 'daily', date, startDate, endDate } = req.query;
    const bounds = getPeriodBounds({
      period,
      date,
      startDate,
      endDate,
      startTime: req.business.businessDayStart,
      endTime: req.business.businessDayEnd,
    });
    const dateFilter = { $gte: bounds.startBusinessDate, $lte: bounds.endBusinessDate };

    const [
      sales,
      expenses,
      commissions,
      commPayments,
      allUnpaidCommissions,
      purchases,
      allPayables,
      products,
      cashiers,
      payments,
      damageMovements,
      unreadNotifications,
      pendingRequestsCount,
    ] = await Promise.all([
      Sale.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
      Expense.find({ businessId: req.businessId, businessDate: dateFilter, approvalStatus: 'approved' }).lean(),
      Commission.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
      CommissionPayment.find({ businessId: req.businessId, businessDate: dateFilter }).lean(),
      Commission.aggregate([
        { $match: { businessId: req.businessId, status: { $in: ['unpaid', 'partially_paid'] } } },
        { $group: { _id: null, total: { $sum: '$unpaidAmount' } } },
      ]),
      StockPurchase.find({ businessId: req.businessId, businessDate: dateFilter }).sort({ purchaseDate: -1 }).lean(),
      StockPurchase.aggregate([
        { $match: { businessId: req.businessId, paymentStatus: { $in: ['unpaid', 'partially_paid'] } } },
        { $group: { _id: null, total: { $sum: '$outstandingAmount' } } },
      ]),
      Product.find({ businessId: req.businessId }).lean(),
      User.find({ businessId: req.businessId, role: 'CASHIER' }).select('fullName username status commissionRate').lean(),
      Payment.find({ businessId: req.businessId, businessDate: dateFilter, status: 'completed' }).lean(),
      InventoryMovement.find({
        businessId: req.businessId,
        businessDate: dateFilter,
        type: { $in: ['damage', 'missing'] },
      }).lean(),
      Notification.find({ businessId: req.businessId, recipientRole: 'ADMIN', isRead: false })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      Request.countDocuments({ businessId: req.businessId, status: 'pending' }),
    ]);

    const activeSales = sales.filter((s) => s.status !== 'cancelled');
    const cancelledSales = sales.filter((s) => s.status === 'cancelled');

    const grossRevenue = roundETB(activeSales.reduce((s, x) => s + x.totalAmount, 0));
    const refundsTotal = roundETB(activeSales.reduce((s, x) => s + (x.refundedAmount || 0), 0));
    const netRevenue = roundETB(Math.max(0, grossRevenue - refundsTotal));

    const grossCogs = roundETB(activeSales.reduce((s, x) => s + x.totalCogs, 0));
    const refundedCogs = roundETB(activeSales.reduce((s, x) => s + (x.refundedCogs || 0), 0));
    const netCogs = roundETB(Math.max(0, grossCogs - refundedCogs));

    const totalExpenditure = roundETB(expenses.reduce((s, x) => s + x.amount, 0));
    const totalCommissionsEarned = roundETB(commissions.reduce((s, x) => s + Math.max(0, x.earnedAmount - x.reversedAmount), 0));
    const paidCommissions = roundETB(commPayments.reduce((s, x) => s + x.amount, 0));
    const unpaidCommissionsPeriod = roundETB(commissions.reduce((s, x) => s + x.unpaidAmount, 0));
    const totalUnpaidCommissionsAll = roundETB(allUnpaidCommissions[0]?.total || 0);

    const profit = calculateProfitSummary({
      netSales: netRevenue,
      cogs: netCogs,
      operatingExpenses: totalExpenditure,
      commissionEarned: totalCommissionsEarned,
    });

    const totalStockPurchaseExpenditure = roundETB(purchases.reduce((s, x) => s + x.totalPurchaseCost, 0));
    const totalSupplierPayables = roundETB(allPayables[0]?.total || 0);

    // Product stats & stock overview
    const totalProducts = products.length;
    const totalStockQuantity = products.reduce((s, p) => s + p.quantity, 0);
    const inventoryValue = roundETB(products.reduce((s, p) => s + p.quantity * p.weightedAvgCost, 0));
    const lowStockProducts = products
      .filter((p) => p.quantity > 0 && p.quantity <= p.minQuantity)
      .map((p) => ({ _id: p._id, productCode: p.productCode, name: p.name, quantity: p.quantity, minQuantity: p.minQuantity }));
    const outOfStockProducts = products
      .filter((p) => p.quantity <= 0)
      .map((p) => ({ _id: p._id, productCode: p.productCode, name: p.name, quantity: p.quantity, minQuantity: p.minQuantity }));

    // Best-selling & least-selling products
    const productSalesMap = new Map();
    for (const s of activeSales) {
      for (const it of s.items || []) {
        const netQty = Math.max(0, it.quantity - (it.refundedQuantity || 0));
        const key = String(it.productId);
        const prev = productSalesMap.get(key) || { productId: it.productId, productName: it.productName, quantitySold: 0, revenue: 0 };
        prev.quantitySold += netQty;
        prev.revenue = roundETB(prev.revenue + it.lineNetTotal);
        productSalesMap.set(key, prev);
      }
    }
    const productSalesArr = Array.from(productSalesMap.values()).sort((a, b) => b.quantitySold - a.quantitySold);
    const totalProductsSold = productSalesArr.reduce((s, p) => s + p.quantitySold, 0);
    const bestSellingProducts = productSalesArr.slice(0, 6);
    const leastSellingProducts = [...productSalesArr].reverse().slice(0, 6);

    // Per-cashier performance
    const cashierStatsMap = new Map(
      cashiers.map((c) => [
        String(c._id),
        {
          cashierId: c._id,
          fullName: c.fullName,
          username: c.username,
          status: c.status,
          commissionRate: c.commissionRate,
          salesCount: 0,
          revenue: 0,
          commissionEarned: 0,
          expenditures: 0,
        },
      ])
    );
    for (const s of activeSales) {
      const k = String(s.cashierId);
      const entry = cashierStatsMap.get(k);
      if (entry) {
        entry.salesCount += 1;
        entry.revenue = roundETB(entry.revenue + Math.max(0, s.totalAmount - (s.refundedAmount || 0)));
      }
    }
    for (const c of commissions) {
      const entry = cashierStatsMap.get(String(c.cashierId));
      if (entry) entry.commissionEarned = roundETB(entry.commissionEarned + Math.max(0, c.earnedAmount - c.reversedAmount));
    }
    for (const e of expenses) {
      const entry = cashierStatsMap.get(String(e.recordedBy));
      if (entry) entry.expenditures = roundETB(entry.expenditures + e.amount);
    }

    // Payment method breakdown
    const paymentBreakdown = { cash: 0, bank_transfer: 0, mobile_payment: 0 };
    for (const p of payments) {
      if (paymentBreakdown[p.method] !== undefined) {
        paymentBreakdown[p.method] = roundETB(paymentBreakdown[p.method] + p.amount);
      }
    }

    // Trend chart series by businessDate
    const seriesDates = listBusinessDates(bounds.startBusinessDate, bounds.endBusinessDate, 366);
    const dayMap = new Map();
    for (const s of activeSales) {
      const d = dayMap.get(s.businessDate) || { revenue: 0, cogs: 0, expenses: 0, commission: 0, salesCount: 0 };
      d.revenue = roundETB(d.revenue + Math.max(0, s.totalAmount - (s.refundedAmount || 0)));
      d.cogs = roundETB(d.cogs + Math.max(0, s.totalCogs - (s.refundedCogs || 0)));
      d.salesCount += 1;
      dayMap.set(s.businessDate, d);
    }
    for (const e of expenses) {
      const d = dayMap.get(e.businessDate) || { revenue: 0, cogs: 0, expenses: 0, commission: 0, salesCount: 0 };
      d.expenses = roundETB(d.expenses + e.amount);
      dayMap.set(e.businessDate, d);
    }
    for (const c of commissions) {
      const d = dayMap.get(c.businessDate) || { revenue: 0, cogs: 0, expenses: 0, commission: 0, salesCount: 0 };
      d.commission = roundETB(d.commission + Math.max(0, c.earnedAmount - c.reversedAmount));
      dayMap.set(c.businessDate, d);
    }

    let chartSeries;
    if (seriesDates.length <= 35) {
      chartSeries = seriesDates.map((bd) => {
        const d = dayMap.get(bd) || { revenue: 0, cogs: 0, expenses: 0, commission: 0, salesCount: 0 };
        const gp = roundETB(d.revenue - d.cogs);
        return {
          label: bd,
          revenue: d.revenue,
          expenses: d.expenses,
          grossProfit: gp,
          netProfit: roundETB(gp - d.expenses - d.commission),
          salesCount: d.salesCount,
        };
      });
    } else {
      // Group by month for yearly/long custom ranges
      const mMap = new Map();
      for (const [bd, d] of dayMap.entries()) {
        const mk = bd.slice(0, 7);
        const prev = mMap.get(mk) || { revenue: 0, cogs: 0, expenses: 0, commission: 0, salesCount: 0 };
        prev.revenue = roundETB(prev.revenue + d.revenue);
        prev.cogs = roundETB(prev.cogs + d.cogs);
        prev.expenses = roundETB(prev.expenses + d.expenses);
        prev.commission = roundETB(prev.commission + d.commission);
        prev.salesCount += d.salesCount;
        mMap.set(mk, prev);
      }
      chartSeries = Array.from(mMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([mk, d]) => {
          const gp = roundETB(d.revenue - d.cogs);
          return {
            label: mk,
            revenue: d.revenue,
            expenses: d.expenses,
            grossProfit: gp,
            netProfit: roundETB(gp - d.expenses - d.commission),
            salesCount: d.salesCount,
          };
        });
    }

    // Expense breakdown by category
    const expCatMap = new Map();
    for (const e of expenses) {
      expCatMap.set(e.categoryName, roundETB((expCatMap.get(e.categoryName) || 0) + e.amount));
    }
    const expenseByCategory = Array.from(expCatMap.entries()).map(([name, value]) => ({ name, value }));

    res.json({
      success: true,
      bounds,
      financial: {
        totalRevenue: netRevenue,
        grossRevenue,
        refundsTotal,
        totalExpenditure,
        cogs: netCogs,
        grossProfit: profit.grossProfit,
        netProfit: profit.netProfit,
        totalCommissions: totalCommissionsEarned,
        paidCommissions,
        unpaidCommissions: unpaidCommissionsPeriod,
        totalUnpaidCommissionsAll,
        totalStockPurchaseExpenditure,
        totalSupplierPayables,
        paymentBreakdown,
      },
      business: {
        totalProducts,
        totalStockQuantity,
        totalProductsSold,
        salesTransactionCount: activeSales.length,
        cancelledTransactionsCount: cancelledSales.length,
        bestSellingProducts,
        leastSellingProducts,
        lowStockProducts,
        outOfStockProducts,
      },
      cashiers: {
        count: cashiers.length,
        performance: Array.from(cashierStatsMap.values()),
      },
      stock: {
        inventoryValue,
        recentPurchases: purchases.slice(0, 8),
        damagedAndMissingCount: damageMovements.reduce((s, m) => s + Math.abs(m.quantityDelta), 0),
        damagedAndMissingValue: roundETB(damageMovements.reduce((s, m) => s + Math.abs(m.totalCostValue), 0)),
        productsNeedingRestock: [...outOfStockProducts, ...lowStockProducts],
      },
      notifications: {
        unread: unreadNotifications,
        pendingRequestsCount,
      },
      charts: {
        trend: chartSeries,
        expenseByCategory,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Permission-gated Cashier Dashboard & Daily Summary.
 * Strictly checks EVERY individual permission on the backend before including a field!
 */
async function getCashierDashboard(req, res, next) {
  try {
    const todayBDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);
    const data = {
      businessDate: todayBDate,
      permissions: req.permissions,
    };

    const needsSales =
      req.hasPermission('finance.daily_revenue.view') ||
      req.hasPermission('finance.daily_profit.view') ||
      req.hasPermission('sales.stats.view') ||
      req.hasPermission('products.sold_count.view');

    let sales = [];
    if (needsSales) {
      sales = await Sale.find({
        businessId: req.businessId,
        cashierId: req.user._id,
        businessDate: todayBDate,
        status: { $ne: 'cancelled' },
      }).lean();
    }

    const netRev = roundETB(sales.reduce((s, x) => s + Math.max(0, x.totalAmount - (x.refundedAmount || 0)), 0));
    const netCogs = roundETB(sales.reduce((s, x) => s + Math.max(0, x.totalCogs - (x.refundedCogs || 0)), 0));

    if (req.hasPermission('finance.daily_revenue.view')) {
      data.dailyRevenue = netRev;
    }
    if (req.hasPermission('sales.stats.view')) {
      data.dailyTransactionCount = sales.length;
    }
    if (req.hasPermission('products.sold_count.view')) {
      data.totalProductsSold = sales.reduce(
        (sum, s) => sum + (s.items || []).reduce((is, it) => is + Math.max(0, it.quantity - (it.refundedQuantity || 0)), 0),
        0
      );
    }

    let ownExpensesTotal = 0;
    if (req.hasPermission('finance.daily_expense.view') || req.hasPermission('finance.daily_profit.view')) {
      const exps = await Expense.find({
        businessId: req.businessId,
        recordedBy: req.user._id,
        businessDate: todayBDate,
        approvalStatus: { $ne: 'rejected' },
      }).lean();
      ownExpensesTotal = roundETB(exps.reduce((s, e) => s + e.amount, 0));
      if (req.hasPermission('finance.daily_expense.view')) {
        data.dailyExpenditure = ownExpensesTotal;
      }
    }

    if (req.hasPermission('commission.rate.view')) {
      data.commissionRate = req.user.commissionRate || 0;
    }
    if (req.hasPermission('commission.amount.view') || req.hasPermission('finance.daily_profit.view')) {
      const comms = await Commission.find({ businessId: req.businessId, cashierId: req.user._id }).lean();
      const todayComm = roundETB(
        comms.filter((c) => c.businessDate === todayBDate).reduce((s, c) => s + Math.max(0, c.earnedAmount - c.reversedAmount), 0)
      );
      if (req.hasPermission('commission.amount.view')) {
        data.commission = {
          today: todayComm,
          totalAccumulated: roundETB(comms.reduce((s, c) => s + Math.max(0, c.earnedAmount - c.reversedAmount), 0)),
          paid: roundETB(comms.reduce((s, c) => s + c.paidAmount, 0)),
          unpaid: roundETB(comms.reduce((s, c) => s + c.unpaidAmount, 0)),
        };
      }
      if (req.hasPermission('finance.daily_profit.view')) {
        const p = calculateProfitSummary({
          netSales: netRev,
          cogs: netCogs,
          operatingExpenses: ownExpensesTotal,
          commissionEarned: todayComm,
        });
        data.dailyNetProfit = p.netProfit;
      }
    }

    if (req.hasPermission('products.bestsellers.view')) {
      const best = await SaleItem.aggregate([
        { $match: { businessId: req.businessId, status: { $ne: 'cancelled' } } },
        { $group: { _id: '$productId', productName: { $first: '$productName' }, totalSold: { $sum: { $subtract: ['$quantity', '$refundedQuantity'] } } } },
        { $sort: { totalSold: -1 } },
        { $limit: 10 },
      ]);
      data.bestSellingProducts = best;
    }

    res.json({ success: true, dashboard: data });
  } catch (err) {
    next(err);
  }
}

/**
 * Stock Manager Dashboard — STRICTLY inventory only (NO revenue, NO profit, NO commissions).
 */
async function getStockManagerDashboard(req, res, next) {
  try {
    const products = await Product.find({ businessId: req.businessId }).lean();
    const recentPurchases = await StockPurchase.find({ businessId: req.businessId })
      .sort({ purchaseDate: -1 })
      .limit(10)
      .select('purchaseNumber productName quantity supplierName purchaseDate businessDate recordedBy')
      .lean();
    const recentMovements = await InventoryMovement.find({ businessId: req.businessId })
      .sort({ createdAt: -1 })
      .limit(15)
      .populate('recordedBy', 'fullName role')
      .lean();

    const lowStock = products
      .filter((p) => p.quantity > 0 && p.quantity <= p.minQuantity)
      .map((p) => ({ _id: p._id, productCode: p.productCode, name: p.name, quantity: p.quantity, minQuantity: p.minQuantity }));
    const outOfStock = products
      .filter((p) => p.quantity <= 0)
      .map((p) => ({ _id: p._id, productCode: p.productCode, name: p.name, quantity: p.quantity, minQuantity: p.minQuantity }));

    res.json({
      success: true,
      dashboard: {
        totalProducts: products.length,
        totalStockQuantity: products.reduce((s, p) => s + p.quantity, 0),
        lowStockCount: lowStock.length,
        outOfStockCount: outOfStock.length,
        lowStockProducts: lowStock,
        outOfStockProducts: outOfStock,
        recentPurchases,
        recentMovements,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getAdminDashboard,
  getCashierDashboard,
  getStockManagerDashboard,
};
