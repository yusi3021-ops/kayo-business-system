/**
 * Kayo Business System — Core Financial & Accounting Engine
 * Currency: ETB ONLY (2 decimal places). NO Tax/VAT.
 *
 * Formulas enforced strictly:
 * 1. Commission per unit = MAX(0, Actual Selling Price − Admin Base Price) × (Commission Rate / 100)
 *    Example: Base 3,000, Actual 4,000, Rate 2% -> (1,000) * 0.02 = 20 ETB commission, owner keeps 980 ETB.
 * 2. Weighted-Average Cost after purchase:
 *    newAvgCost = (existingQty * existingAvgCost + purchasedQty * landedUnitCost) / (existingQty + purchasedQty)
 * 3. Landed Unit Cost on purchase:
 *    landedUnitCost = (purchasedQty * buyingPricePerUnit + additionalPurchaseCosts) / purchasedQty
 * 4. Gross Profit = Net Sales (revenue after discounts and refunds) − COGS
 * 5. Net Profit = Gross Profit − Operating Expenses − Commission (counted EXACTLY ONCE)
 */

function roundETB(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Calculate line item pricing & commission.
 * @param {object} params
 * @param {number} params.basePrice - Admin-defined base selling price per unit
 * @param {number} params.actualSellingPrice - Actual unit selling price charged to customer
 * @param {number} params.quantity - Quantity sold (> 0)
 * @param {number} params.commissionRate - Percentage rate (e.g. 2 means 2%)
 * @param {number} [params.discount=0] - Line discount in ETB
 */
function calculateSaleLine({ basePrice, actualSellingPrice, quantity, commissionRate, discount = 0 }) {
  const qty = Number(quantity);
  const base = roundETB(basePrice);
  const actual = roundETB(actualSellingPrice);
  const rate = Math.max(0, Number(commissionRate) || 0);
  const lineDiscount = Math.max(0, roundETB(discount));

  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  if (actual < 0 || base < 0) {
    throw new Error('Prices cannot be negative.');
  }

  const grossBaseTotal = roundETB(base * qty);
  const grossActualTotal = roundETB(actual * qty);
  const additionalAmountPerUnit = Math.max(0, roundETB(actual - base));
  const additionalAmountTotal = roundETB(additionalAmountPerUnit * qty);

  // Commission = (Actual Selling Price - Admin Base Price) * Commission Rate
  const commissionPerUnit = roundETB(additionalAmountPerUnit * (rate / 100));
  const commissionTotal = roundETB(additionalAmountTotal * (rate / 100));
  const ownerShareFromAdditional = roundETB(additionalAmountTotal - commissionTotal);

  const lineNetTotal = Math.max(0, roundETB(grossActualTotal - lineDiscount));

  return {
    quantity: qty,
    basePrice: base,
    actualSellingPrice: actual,
    grossBaseTotal,
    grossActualTotal,
    additionalAmountPerUnit,
    additionalAmountTotal,
    commissionRate: rate,
    commissionPerUnit,
    commissionTotal,
    ownerShareFromAdditional,
    discount: lineDiscount,
    lineNetTotal,
  };
}

/**
 * Landed unit cost and updated weighted-average cost on stock purchase.
 */
function calculateWeightedAverageCost({
  existingQty,
  existingAvgCost,
  purchasedQty,
  buyingPricePerUnit,
  additionalCost = 0,
}) {
  const oldQty = Math.max(0, Number(existingQty) || 0);
  const oldAvg = Math.max(0, Number(existingAvgCost) || 0);
  const addQty = Number(purchasedQty);
  const unitBuy = Math.max(0, Number(buyingPricePerUnit) || 0);
  const extra = Math.max(0, Number(additionalCost) || 0);

  if (!Number.isFinite(addQty) || addQty <= 0) {
    throw new Error('Purchased quantity must be greater than zero.');
  }

  const merchandiseCost = roundETB(addQty * unitBuy);
  const totalPurchaseCost = roundETB(merchandiseCost + extra);
  const landedUnitCost = roundETB(totalPurchaseCost / addQty);

  const newQty = oldQty + addQty;
  const newWeightedAvgCost =
    newQty > 0 ? roundETB((oldQty * oldAvg + totalPurchaseCost) / newQty) : landedUnitCost;

  return {
    merchandiseCost,
    additionalCost: roundETB(extra),
    totalPurchaseCost,
    landedUnitCost,
    newQty,
    newWeightedAvgCost,
  };
}

/**
 * Calculates profit summary ensuring commission is counted EXACTLY ONCE.
 */
function calculateProfitSummary({ netSales, cogs, operatingExpenses, commissionEarned }) {
  const rev = roundETB(netSales);
  const cost = roundETB(cogs);
  const exp = roundETB(operatingExpenses);
  const comm = roundETB(commissionEarned);

  const grossProfit = roundETB(rev - cost);
  const netProfit = roundETB(grossProfit - exp - comm);

  return {
    netSales: rev,
    cogs: cost,
    grossProfit,
    operatingExpenses: exp,
    commission: comm,
    netProfit,
  };
}

/**
 * Determines effective commission rate for a sale line:
 * Priority: explicit product override (if > 0 or specifically set) -> cashier rate -> 0.
 * If cashier rate is 0, admin intentionally disabled commission for this cashier unless product overrides?
 * Spec: "assign and change rates, set different rates per cashier, optionally different rates per product, set commission to zero".
 * Rule implemented:
 * - If product.commissionRateOverride === true (or explicit numeric >= 0 set on product overriding default), use product.commissionRate.
 * - Else use cashier.commissionRate (which can be 0).
 */
function resolveCommissionRate({ product, cashier }) {
  if (product && product.useProductCommissionRate && typeof product.commissionRate === 'number') {
    return Math.max(0, product.commissionRate);
  }
  if (cashier && typeof cashier.commissionRate === 'number') {
    return Math.max(0, cashier.commissionRate);
  }
  if (product && typeof product.commissionRate === 'number') {
    return Math.max(0, product.commissionRate);
  }
  return 0;
}

/**
 * Validates that a commission payout is ONLY for the month in which it was earned
 * (monthly-only payout policy confirmed in specification).
 * Rule: "commission payouts are MONTHLY ONLY. Commissions may be paid ONLY up to the end
 * of the month in which they were earned. No daily, weekly, or threshold-based payouts."
 */
function isValidMonthlyPayoutDate({ earnedMonth, payoutMonth }) {
  // earnedMonth and payoutMonth are "YYYY-MM"
  if (!/^\d{4}-\d{2}$/.test(String(earnedMonth)) || !/^\d{4}-\d{2}$/.test(String(payoutMonth))) {
    return false;
  }
  return payoutMonth === earnedMonth;
}

module.exports = {
  roundETB,
  calculateSaleLine,
  calculateWeightedAverageCost,
  calculateProfitSummary,
  resolveCommissionRate,
  isValidMonthlyPayoutDate,
};
