const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateSaleLine,
  calculateWeightedAverageCost,
  calculateProfitSummary,
  isValidMonthlyPayoutDate,
} = require('../src/utilities/accounting');
const {
  getBusinessDateForTimestamp,
  getBusinessDayBounds,
  addisToUtcDate,
} = require('../src/utilities/businessDay');
const { gregorianToEthiopian, ethiopianToGregorian } = require('../src/utilities/ethiopianCalendar');

test('Commission formula matches spec example exactly', () => {
  // Base 3,000 ETB, Actual 4,000 ETB, Additional 1,000 ETB, Rate 2% -> 20 ETB commission, owner keeps 980 ETB
  const res = calculateSaleLine({
    basePrice: 3000,
    actualSellingPrice: 4000,
    quantity: 1,
    commissionRate: 2,
  });
  assert.equal(res.additionalAmountPerUnit, 1000);
  assert.equal(res.commissionPerUnit, 20);
  assert.equal(res.commissionTotal, 20);
  assert.equal(res.ownerShareFromAdditional, 980);
});

test('Commission is 0 when sold at or below base price', () => {
  const res = calculateSaleLine({ basePrice: 3000, actualSellingPrice: 3000, quantity: 3, commissionRate: 5 });
  assert.equal(res.commissionTotal, 0);
});

test('Weighted average cost includes additional purchase costs', () => {
  // Existing 10 units @ 2,000 = 20,000; Purchase 20 units @ 2,500 + 2,000 extra = 52,000
  // Total = 72,000 / 30 = 2,400 ETB weighted avg
  const res = calculateWeightedAverageCost({
    existingQty: 10,
    existingAvgCost: 2000,
    purchasedQty: 20,
    buyingPricePerUnit: 2500,
    additionalCost: 2000,
  });
  assert.equal(res.totalPurchaseCost, 52000);
  assert.equal(res.landedUnitCost, 2600);
  assert.equal(res.newQty, 30);
  assert.equal(res.newWeightedAvgCost, 2400);
});

test('Gross & Net Profit match spec example (commission counted once)', () => {
  // Revenue 100,000; COGS 60,000; GP 40,000; Expenses 3,000; Commission 2,000; NP 35,000
  const p = calculateProfitSummary({
    netSales: 100000,
    cogs: 60000,
    operatingExpenses: 3000,
    commissionEarned: 2000,
  });
  assert.equal(p.grossProfit, 40000);
  assert.equal(p.netProfit, 35000);
});

test('Monthly-only commission payout rule', () => {
  assert.equal(isValidMonthlyPayoutDate({ earnedMonth: '2026-12', payoutMonth: '2026-12' }), true);
  assert.equal(isValidMonthlyPayoutDate({ earnedMonth: '2026-11', payoutMonth: '2026-12' }), false);
});

test('Flexible Addis Ababa business-day boundary: 18:00-18:00', () => {
  const before = addisToUtcDate(2026, 12, 29, 17, 59, 0);
  const atBoundary = addisToUtcDate(2026, 12, 29, 18, 0, 0);
  assert.equal(getBusinessDateForTimestamp(before, '18:00'), '2026-12-28');
  assert.equal(getBusinessDateForTimestamp(atBoundary, '18:00'), '2026-12-29');

  const bounds = getBusinessDayBounds('2026-12-29', '18:00', '18:00');
  assert.equal(bounds.end.getTime() - bounds.start.getTime(), 24 * 60 * 60 * 1000);
});

test('Flexible Addis Ababa business-day boundary: 00:00-00:00', () => {
  const early = addisToUtcDate(2026, 12, 29, 0, 5, 0);
  const late = addisToUtcDate(2026, 12, 29, 23, 55, 0);
  assert.equal(getBusinessDateForTimestamp(early, '00:00'), '2026-12-29');
  assert.equal(getBusinessDateForTimestamp(late, '00:00'), '2026-12-29');
  const bounds = getBusinessDayBounds('2026-12-29', '00:00', '00:00');
  assert.equal(bounds.end.getTime() - bounds.start.getTime(), 24 * 60 * 60 * 1000);
});

test('Ethiopian <-> Gregorian calendar round-trip', () => {
  // 2026-09-11 Gregorian is Meskerem 1, 2019 Ethiopian
  const eth = gregorianToEthiopian(2026, 9, 11);
  assert.equal(eth.year, 2019);
  assert.equal(eth.month, 1);
  assert.equal(eth.day, 1);

  const back = ethiopianToGregorian(eth.year, eth.month, eth.day);
  assert.deepEqual(back, { year: 2026, month: 9, day: 11 });
});
