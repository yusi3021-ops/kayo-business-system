const {
  Sale,
  SaleItem,
  Payment,
  Product,
  ProductPrice,
  Commission,
  InventoryMovement,
  Refund,
} = require('../models');
const { runInTransaction } = require('../config/db');
const { getBusinessDateForTimestamp, getMonthKey, getPeriodBounds } = require('../utilities/businessDay');
const { calculateSaleLine, resolveCommissionRate, roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');
const { createNotification, checkProductStockAlert } = require('../utilities/notifications');

async function generateReceiptNumber(businessId, businessDate) {
  const count = await Sale.countDocuments({ businessId, businessDate });
  const compact = businessDate.replace(/-/g, '');
  return `KY-${compact}-${String(count + 1).padStart(4, '0')}`;
}

/**
 * Consume COGS either using FIFO purchase lots or product's weighted-average cost.
 */
async function consumeCOGS(businessId, product, qty, method, session) {
  if (method !== 'fifo') {
    const unitCost = roundETB(product.weightedAvgCost);
    return { unitCost, cogsTotal: roundETB(unitCost * qty) };
  }

  const qOpt = session ? { session } : {};
  const lots = await ProductPrice.find(
    {
      businessId,
      productId: product._id,
      type: 'purchase_lot',
      remainingLotQty: { $gt: 0 },
    },
    null,
    qOpt
  ).sort({ createdAt: 1 });

  let remainingToCost = qty;
  let totalCost = 0;

  for (const lot of lots) {
    if (remainingToCost <= 0) break;
    const take = Math.min(lot.remainingLotQty, remainingToCost);
    const lotUnit = lot.landedUnitCost || lot.buyingPrice || product.weightedAvgCost;
    totalCost += take * lotUnit;
    lot.remainingLotQty -= take;
    await lot.save(qOpt);
    remainingToCost -= take;
  }

  if (remainingToCost > 0) {
    totalCost += remainingToCost * product.weightedAvgCost;
  }

  const cogsTotal = roundETB(totalCost);
  const unitCost = roundETB(cogsTotal / qty);
  return { unitCost, cogsTotal };
}

/**
 * EXACT 16-Step Atomic Sale Process:
 * - Idempotent via `idempotencyKey` (safe offline sync)
 * - Verifies available stock (NEVER negative)
 * - Uses Admin base selling price from DB (never trusts client base price)
 * - Calculates additional amount, commission (saved with frozen rate!), discount, charges
 * - Saves Sale FIRST inside ACID transaction, then decrements stock atomically,
 *   saves SaleItem, Payment, Commission, InventoryMovement, checks alerts.
 */
async function createSale(req, res, next) {
  try {
    const {
      items,
      paymentMethod,
      splitBreakdown = {},
      amountReceived,
      additionalCharges = 0,
      orderDiscount = 0,
      customerName = 'Walk-in Customer',
      customerPhone = '',
      notes = '',
      idempotencyKey = null,
      offlineCreatedAt = null,
      syncedFromOffline = false,
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one product item is required.' });
    }
    if (!['cash', 'bank_transfer', 'mobile_payment', 'split'].includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: 'Invalid payment method.' });
    }

    // Idempotency guard (prevents duplicate offline sync sales)
    if (idempotencyKey) {
      const existing = await Sale.findOne({ businessId: req.businessId, idempotencyKey }).lean();
      if (existing) {
        return res.json({
          success: true,
          duplicatePrevented: true,
          message: 'Sale was already synchronized.',
          sale: existing,
        });
      }
    }

    const canOverridePrice = req.user.role === 'ADMIN' || req.hasPermission('sales.override_price');
    const canApplyDiscount = req.user.role === 'ADMIN' || req.hasPermission('sales.apply_discount');

    const now = new Date();
    const effectiveSaleDate = now; // Keeps server timestamp for ledger accuracy; offlineCreatedAt recorded separately
    const businessDate = getBusinessDateForTimestamp(effectiveSaleDate, req.business.businessDayStart);
    const earnedMonth = getMonthKey(businessDate);
    const extraCharges = roundETB(Math.max(0, Number(additionalCharges) || 0));
    const cartDiscount = canApplyDiscount ? roundETB(Math.max(0, Number(orderDiscount) || 0)) : 0;

    const saleResult = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const preparedItems = [];
      let subtotalBase = 0;
      let subtotalActual = 0;
      let totalAdditionalAmount = 0;
      let totalLineDiscount = 0;
      let totalCogs = 0;
      let totalCommission = 0;

      for (const reqItem of items) {
        const qty = Math.floor(Number(reqItem.quantity));
        if (!reqItem.productId || !Number.isFinite(qty) || qty < 1) {
          throw Object.assign(new Error('Each item must have a valid product and positive quantity.'), { statusCode: 400 });
        }

        const product = await Product.findOne({ _id: reqItem.productId, businessId: req.businessId, status: 'active' }, null, qOpt);
        if (!product) {
          throw Object.assign(new Error('Product not found or inactive.'), { statusCode: 404 });
        }

        // Strict stock check
        if (product.quantity < qty) {
          throw Object.assign(
            new Error(`Insufficient stock for ${product.name}. Requested: ${qty}, Available: ${product.quantity}.`),
            { statusCode: 400 }
          );
        }

        // Always read authoritative base selling price from DB
        const basePrice = product.sellingPrice;
        const requestedActual = typeof reqItem.actualSellingPrice !== 'undefined' ? Number(reqItem.actualSellingPrice) : basePrice;
        const actualSellingPrice = canOverridePrice ? roundETB(Math.max(basePrice, requestedActual)) : basePrice;
        const lineDiscount = canApplyDiscount ? roundETB(Math.max(0, Number(reqItem.discount) || 0)) : 0;

        // Resolve & lock commission rate at time of sale
        const rate = resolveCommissionRate({ product, cashier: req.user });
        const lineCalc = calculateSaleLine({
          basePrice,
          actualSellingPrice,
          quantity: qty,
          commissionRate: rate,
          discount: lineDiscount,
        });

        const cogsInfo = await consumeCOGS(req.businessId, product, qty, req.business.cogsMethod, session);

        preparedItems.push({
          product,
          embedded: {
            productId: product._id,
            productCode: product.productCode,
            productName: product.name,
            quantity: qty,
            basePrice: lineCalc.basePrice,
            actualSellingPrice: lineCalc.actualSellingPrice,
            additionalAmountPerUnit: lineCalc.additionalAmountPerUnit,
            additionalAmountTotal: lineCalc.additionalAmountTotal,
            commissionRate: lineCalc.commissionRate,
            commissionPerUnit: lineCalc.commissionPerUnit,
            commissionTotal: lineCalc.commissionTotal,
            discount: lineCalc.discount,
            lineGrossTotal: lineCalc.grossActualTotal,
            lineNetTotal: lineCalc.lineNetTotal,
            unitCost: cogsInfo.unitCost,
            cogsTotal: cogsInfo.cogsTotal,
            refundedQuantity: 0,
          },
        });

        subtotalBase += lineCalc.grossBaseTotal;
        subtotalActual += lineCalc.grossActualTotal;
        totalAdditionalAmount += lineCalc.additionalAmountTotal;
        totalLineDiscount += lineCalc.discount;
        totalCogs += cogsInfo.cogsTotal;
        totalCommission += lineCalc.commissionTotal;
      }

      const totalDiscount = roundETB(totalLineDiscount + cartDiscount);
      const totalAmount = Math.max(0, roundETB(subtotalActual - totalDiscount + extraCharges));

      // Validate payment amounts
      let finalSplit = { cash: 0, bank_transfer: 0, mobile_payment: 0 };
      let received = roundETB(Number(amountReceived));
      if (paymentMethod === 'split') {
        finalSplit = {
          cash: roundETB(Math.max(0, Number(splitBreakdown.cash) || 0)),
          bank_transfer: roundETB(Math.max(0, Number(splitBreakdown.bank_transfer) || 0)),
          mobile_payment: roundETB(Math.max(0, Number(splitBreakdown.mobile_payment) || 0)),
        };
        const splitSum = roundETB(finalSplit.cash + finalSplit.bank_transfer + finalSplit.mobile_payment);
        if (splitSum + 0.01 < totalAmount) {
          throw Object.assign(new Error(`Split payments (${splitSum} ETB) are less than total (${totalAmount} ETB).`), { statusCode: 400 });
        }
        received = splitSum;
      } else {
        if (!Number.isFinite(received) || received + 0.01 < totalAmount) {
          throw Object.assign(new Error(`Amount received (${received || 0} ETB) is less than total (${totalAmount} ETB).`), { statusCode: 400 });
        }
        finalSplit[paymentMethod] = totalAmount;
      }
      const changeGiven = roundETB(Math.max(0, received - totalAmount));
      const receiptNumber = await generateReceiptNumber(req.businessId, businessDate);

      // Step 13: SAVE THE SALE FIRST
      const [sale] = await Sale.create(
        [
          {
            businessId: req.businessId,
            receiptNumber,
            idempotencyKey: idempotencyKey || null,
            cashierId: req.user._id,
            cashierName: req.user.fullName,
            customerName: String(customerName).trim() || 'Walk-in Customer',
            customerPhone: String(customerPhone).trim(),
            items: preparedItems.map((p) => p.embedded),
            subtotalBase: roundETB(subtotalBase),
            subtotalActual: roundETB(subtotalActual),
            totalAdditionalAmount: roundETB(totalAdditionalAmount),
            totalDiscount,
            additionalCharges: extraCharges,
            totalAmount,
            totalCogs: roundETB(totalCogs),
            totalCommission: roundETB(totalCommission),
            paymentMethod,
            splitBreakdown: finalSplit,
            amountReceived: received,
            changeGiven,
            status: 'completed',
            syncedFromOffline: Boolean(syncedFromOffline),
            offlineCreatedAt: offlineCreatedAt ? new Date(offlineCreatedAt) : null,
            saleDate: effectiveSaleDate,
            businessDate,
            earnedMonth,
            notes: String(notes).trim(),
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      // Step 14: Atomically decrement stock (conditional $gte prevents negative stock even under race conditions!)
      for (const { product, embedded } of preparedItems) {
        const updatedProduct = await Product.findOneAndUpdate(
          { _id: product._id, businessId: req.businessId, quantity: { $gte: embedded.quantity } },
          { $inc: { quantity: -embedded.quantity } },
          { new: true, ...qOpt }
        );
        if (!updatedProduct) {
          throw Object.assign(
            new Error(`Concurrent stock change prevented sale of ${product.name}. Please retry.`),
            { statusCode: 409 }
          );
        }

        await SaleItem.create(
          [
            {
              businessId: req.businessId,
              saleId: sale._id,
              productId: product._id,
              productName: product.name,
              cashierId: req.user._id,
              quantity: embedded.quantity,
              basePrice: embedded.basePrice,
              actualSellingPrice: embedded.actualSellingPrice,
              commissionRate: embedded.commissionRate,
              commissionTotal: embedded.commissionTotal,
              discount: embedded.discount,
              lineNetTotal: embedded.lineNetTotal,
              unitCost: embedded.unitCost,
              cogsTotal: embedded.cogsTotal,
              saleDate: effectiveSaleDate,
              businessDate,
              status: 'completed',
            },
          ],
          qOpt
        );

        await InventoryMovement.create(
          [
            {
              businessId: req.businessId,
              productId: product._id,
              productName: product.name,
              type: 'sale',
              quantityDelta: -embedded.quantity,
              quantityBefore: updatedProduct.quantity + embedded.quantity,
              quantityAfter: updatedProduct.quantity,
              unitCost: embedded.unitCost,
              totalCostValue: embedded.cogsTotal,
              referenceModel: 'Sale',
              referenceId: sale._id,
              reason: `Sale ${receiptNumber}`,
              businessDate,
              recordedBy: req.user._id,
            },
          ],
          qOpt
        );

        // Step 15: Record Commission (only when > 0, with locked historical rate)
        if (embedded.commissionTotal > 0) {
          await Commission.create(
            [
              {
                businessId: req.businessId,
                saleId: sale._id,
                receiptNumber,
                cashierId: req.user._id,
                cashierName: req.user.fullName,
                productId: product._id,
                productName: product.name,
                quantity: embedded.quantity,
                basePrice: embedded.basePrice,
                actualSellingPrice: embedded.actualSellingPrice,
                additionalAmount: embedded.additionalAmountTotal,
                commissionRate: embedded.commissionRate,
                earnedAmount: embedded.commissionTotal,
                paidAmount: 0,
                reversedAmount: 0,
                unpaidAmount: embedded.commissionTotal,
                status: 'unpaid',
                saleDate: effectiveSaleDate,
                businessDate,
                earnedMonth,
                recordedBy: req.user._id,
              },
            ],
            qOpt
          );
        }

        await checkProductStockAlert(updatedProduct, session);
      }

      // Save Payment ledger entries
      const paymentDocs = [];
      for (const methodKey of ['cash', 'bank_transfer', 'mobile_payment']) {
        if (finalSplit[methodKey] > 0) {
          paymentDocs.push({
            businessId: req.businessId,
            saleId: sale._id,
            method: methodKey,
            amount: finalSplit[methodKey],
            status: 'completed',
            businessDate,
            recordedBy: req.user._id,
          });
        }
      }
      if (paymentDocs.length > 0) {
        await Payment.insertMany(paymentDocs, qOpt);
      }

      // Check unusual discount alert
      const discountThreshold = req.business.unusualDiscountPercent ?? 15;
      if (subtotalActual > 0 && (totalDiscount / subtotalActual) * 100 >= discountThreshold) {
        await createNotification({
          businessId: req.businessId,
          recipientRole: 'ADMIN',
          type: 'unusual_discount',
          severity: 'warning',
          title: 'Unusual Discount Alert',
          message: `Sale ${receiptNumber} by ${req.user.fullName} applied ${roundETB(totalDiscount)} ETB discount (${Math.round((totalDiscount / subtotalActual) * 100)}%).`,
          referenceModel: 'Sale',
          referenceId: sale._id,
          session,
        });
      }

      await logAudit({
        businessId: req.businessId,
        req,
        action: syncedFromOffline ? 'SALE_SYNCED_OFFLINE' : 'SALE_CREATED',
        entity: 'Sale',
        entityId: sale._id,
        details: { receiptNumber, totalAmount, totalCommission, paymentMethod },
        session,
      });

      return sale;
    });

    // Sanitize commission/COGS fields if cashier lacks permission
    const responseSale = saleResult.toObject();
    if (req.user.role !== 'ADMIN') {
      delete responseSale.totalCogs;
      responseSale.items = responseSale.items.map((it) => {
        const clean = { ...it };
        delete clean.unitCost;
        delete clean.cogsTotal;
        if (!req.hasPermission('commission.amount.view')) {
          delete clean.commissionPerUnit;
          delete clean.commissionTotal;
        }
        if (!req.hasPermission('commission.rate.view')) {
          delete clean.commissionRate;
        }
        return clean;
      });
      if (!req.hasPermission('commission.amount.view')) {
        delete responseSale.totalCommission;
      }
    }

    res.status(201).json({
      success: true,
      message: `Sale ${responseSale.receiptNumber} completed.`,
      sale: responseSale,
      receipt: {
        systemName: req.business.systemName,
        currency: 'ETB',
        ...responseSale,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Safe batch idempotent sync for pending offline sales.
 */
async function syncOfflineSales(req, res, next) {
  try {
    const { sales: pendingSales } = req.body;
    if (!Array.isArray(pendingSales) || pendingSales.length === 0) {
      return res.json({ success: true, results: [] });
    }

    const results = [];
    for (const draft of pendingSales) {
      if (!draft.idempotencyKey) {
        results.push({ ok: false, error: 'Missing idempotencyKey.' });
        continue;
      }
      // Re-use createSale logic via internal synthetic req/res capture
      try {
        const existing = await Sale.findOne({ businessId: req.businessId, idempotencyKey: draft.idempotencyKey }).lean();
        if (existing) {
          results.push({ idempotencyKey: draft.idempotencyKey, ok: true, duplicatePrevented: true, receiptNumber: existing.receiptNumber });
          continue;
        }
        let captured = null;
        let capturedStatus = 200;
        const fakeReq = {
          ...req,
          body: { ...draft, syncedFromOffline: true },
        };
        const fakeRes = {
          status(code) { capturedStatus = code; return this; },
          json(body) { captured = body; return this; },
        };
        await createSale(fakeReq, fakeRes, (err) => {
          captured = { success: false, message: err.message };
          capturedStatus = err.statusCode || 400;
        });
        if (captured && captured.success) {
          results.push({
            idempotencyKey: draft.idempotencyKey,
            ok: true,
            receiptNumber: captured.sale?.receiptNumber,
          });
        } else {
          results.push({
            idempotencyKey: draft.idempotencyKey,
            ok: false,
            status: capturedStatus,
            error: captured?.message || 'Sync rejected by server.',
          });
        }
      } catch (e) {
        results.push({ idempotencyKey: draft.idempotencyKey, ok: false, error: e.message });
      }
    }

    res.json({ success: true, results });
  } catch (err) {
    next(err);
  }
}

async function listSales(req, res, next) {
  try {
    const { period, date, startDate, endDate, cashierId, status, paymentMethod, search } = req.query;
    const filter = { businessId: req.businessId };

    if (req.user.role === 'CASHIER') {
      filter.cashierId = req.user._id;
    } else if (cashierId) {
      filter.cashierId = cashierId;
    }

    if (status && ['completed', 'partially_refunded', 'refunded', 'cancelled'].includes(status)) {
      filter.status = status;
    }
    if (paymentMethod && ['cash', 'bank_transfer', 'mobile_payment', 'split'].includes(paymentMethod)) {
      filter.paymentMethod = paymentMethod;
    }
    if (search) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ receiptNumber: rx }, { customerName: rx }, { cashierName: rx }];
    }

    if (period) {
      const bounds = getPeriodBounds({
        period,
        date,
        startDate,
        endDate,
        startTime: req.business.businessDayStart,
        endTime: req.business.businessDayEnd,
      });
      filter.businessDate = { $gte: bounds.startBusinessDate, $lte: bounds.endBusinessDate };
    }

    const sales = await Sale.find(filter).sort({ saleDate: -1 }).limit(300).lean();
    const isAdmin = req.user.role === 'ADMIN';
    const showCommAmt = isAdmin || req.hasPermission('commission.amount.view');
    const showCommRate = isAdmin || req.hasPermission('commission.rate.view');

    const cleaned = sales.map((s) => {
      const out = { ...s };
      if (!isAdmin) {
        delete out.totalCogs;
        delete out.refundedCogs;
      }
      if (!showCommAmt) {
        delete out.totalCommission;
        delete out.refundedCommission;
      }
      out.items = (out.items || []).map((it) => {
        const cleanIt = { ...it };
        if (!isAdmin) { delete cleanIt.unitCost; delete cleanIt.cogsTotal; }
        if (!showCommAmt) { delete cleanIt.commissionPerUnit; delete cleanIt.commissionTotal; }
        if (!showCommRate) { delete cleanIt.commissionRate; }
        return cleanIt;
      });
      return out;
    });

    res.json({ success: true, sales: cleaned });
  } catch (err) {
    next(err);
  }
}

async function getSaleDetail(req, res, next) {
  try {
    const filter = { _id: req.params.id, businessId: req.businessId };
    if (req.user.role === 'CASHIER') filter.cashierId = req.user._id;
    const sale = await Sale.findOne(filter).lean();
    if (!sale) return res.status(404).json({ success: false, message: 'Sale not found.' });

    const refunds = await Refund.find({ businessId: req.businessId, saleId: sale._id }).lean();
    const isAdmin = req.user.role === 'ADMIN';
    if (!isAdmin) {
      delete sale.totalCogs;
      if (!req.hasPermission('commission.amount.view')) delete sale.totalCommission;
    }
    res.json({ success: true, sale, refunds });
  } catch (err) {
    next(err);
  }
}

/**
 * Process a refund (partial or full) — ADMIN only.
 * Reverses revenue, COGS, restocks inventory (if checked), and reverses commission proportionally.
 * NEVER deletes or overwrites the original Sale record!
 */
async function refundSale(req, res, next) {
  try {
    const { items, reason, paymentMethod = 'cash' } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Refund reason is required.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Select at least one item to refund.' });
    }

    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    const result = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const sale = await Sale.findOne({ _id: req.params.id, businessId: req.businessId }, null, qOpt);
      if (!sale) throw Object.assign(new Error('Sale not found.'), { statusCode: 404 });
      if (sale.status === 'cancelled' || sale.status === 'refunded') {
        throw Object.assign(new Error('This sale is already cancelled or fully refunded.'), { statusCode: 400 });
      }

      const refundItems = [];
      let totalRefundAmount = 0;
      let totalCogsReversed = 0;
      let totalCommissionReversed = 0;

      for (const reqIt of items) {
        const saleItem = sale.items.find((i) => String(i.productId) === String(reqIt.productId));
        if (!saleItem) continue;
        const maxRefundable = saleItem.quantity - (saleItem.refundedQuantity || 0);
        const qty = Math.floor(Number(reqIt.quantity));
        if (!qty || qty <= 0 || qty > maxRefundable) {
          throw Object.assign(
            new Error(`Invalid refund qty for ${saleItem.productName}. Max refundable: ${maxRefundable}.`),
            { statusCode: 400 }
          );
        }

        const ratio = qty / saleItem.quantity;
        const refundAmount = roundETB(saleItem.lineNetTotal * ratio);
        const cogsReversed = roundETB(saleItem.cogsTotal * ratio);
        const commissionReversed = roundETB(saleItem.commissionTotal * ratio);
        const restock = reqIt.restock !== false;

        saleItem.refundedQuantity = (saleItem.refundedQuantity || 0) + qty;
        await SaleItem.updateOne(
          { saleId: sale._id, productId: saleItem.productId },
          { $inc: { refundedQuantity: qty } },
          qOpt
        );

        if (restock) {
          const prod = await Product.findOneAndUpdate(
            { _id: saleItem.productId, businessId: req.businessId },
            { $inc: { quantity: qty } },
            { new: true, ...qOpt }
          );
          if (prod) {
            await InventoryMovement.create(
              [
                {
                  businessId: req.businessId,
                  productId: prod._id,
                  productName: prod.name,
                  type: 'refund_restock',
                  quantityDelta: qty,
                  quantityBefore: prod.quantity - qty,
                  quantityAfter: prod.quantity,
                  unitCost: saleItem.unitCost,
                  totalCostValue: cogsReversed,
                  referenceModel: 'Sale',
                  referenceId: sale._id,
                  reason: `Refund restock for ${sale.receiptNumber}: ${reason}`,
                  businessDate,
                  recordedBy: req.user._id,
                },
              ],
              qOpt
            );
          }
        }

        // Reverse proportional commission
        if (commissionReversed > 0) {
          const comm = await Commission.findOne({ saleId: sale._id, productId: saleItem.productId }, null, qOpt);
          if (comm) {
            comm.reversedAmount = roundETB(comm.reversedAmount + commissionReversed);
            comm.unpaidAmount = roundETB(Math.max(0, comm.earnedAmount - comm.paidAmount - comm.reversedAmount));
            if (comm.reversedAmount + 0.01 >= comm.earnedAmount) comm.status = 'reversed';
            else if (comm.paidAmount > 0 && comm.unpaidAmount <= 0) comm.status = 'paid';
            else if (comm.paidAmount > 0) comm.status = 'partially_paid';
            await comm.save(qOpt);
          }
        }

        refundItems.push({
          productId: saleItem.productId,
          productName: saleItem.productName,
          quantity: qty,
          refundAmount,
          cogsReversed,
          commissionReversed,
          restock,
        });
        totalRefundAmount += refundAmount;
        totalCogsReversed += cogsReversed;
        totalCommissionReversed += commissionReversed;
      }

      if (refundItems.length === 0) {
        throw Object.assign(new Error('No valid refund items provided.'), { statusCode: 400 });
      }

      const [refund] = await Refund.create(
        [
          {
            businessId: req.businessId,
            saleId: sale._id,
            receiptNumber: sale.receiptNumber,
            items: refundItems,
            totalRefundAmount: roundETB(totalRefundAmount),
            totalCogsReversed: roundETB(totalCogsReversed),
            totalCommissionReversed: roundETB(totalCommissionReversed),
            paymentMethod,
            reason: String(reason).trim(),
            refundDate: new Date(),
            businessDate,
            processedBy: req.user._id,
          },
        ],
        qOpt
      );

      sale.refundedAmount = roundETB((sale.refundedAmount || 0) + totalRefundAmount);
      sale.refundedCogs = roundETB((sale.refundedCogs || 0) + totalCogsReversed);
      sale.refundedCommission = roundETB((sale.refundedCommission || 0) + totalCommissionReversed);

      const allRefunded = sale.items.every((i) => (i.refundedQuantity || 0) >= i.quantity);
      sale.status = allRefunded ? 'refunded' : 'partially_refunded';
      await sale.save(qOpt);

      await logAudit({
        businessId: req.businessId,
        req,
        action: 'SALE_REFUNDED',
        entity: 'Sale',
        entityId: sale._id,
        details: { receiptNumber: sale.receiptNumber, refundAmount: totalRefundAmount, reason },
        session,
      });

      return { sale, refund };
    });

    res.status(201).json({ success: true, message: 'Refund processed and commission/stock adjusted.', ...result });
  } catch (err) {
    next(err);
  }
}

/**
 * Cancel a completed sale (ADMIN only) — restores stock, reverses commission, preserves audit trail.
 */
async function cancelSale(req, res, next) {
  try {
    const { reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'Cancellation reason is required.' });
    }

    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    const sale = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const doc = await Sale.findOne({ _id: req.params.id, businessId: req.businessId }, null, qOpt);
      if (!doc) throw Object.assign(new Error('Sale not found.'), { statusCode: 404 });
      if (doc.status === 'cancelled') throw Object.assign(new Error('Sale is already cancelled.'), { statusCode: 400 });

      for (const item of doc.items) {
        const unrefundedQty = item.quantity - (item.refundedQuantity || 0);
        if (unrefundedQty > 0) {
          const prod = await Product.findOneAndUpdate(
            { _id: item.productId, businessId: req.businessId },
            { $inc: { quantity: unrefundedQty } },
            { new: true, ...qOpt }
          );
          if (prod) {
            await InventoryMovement.create(
              [
                {
                  businessId: req.businessId,
                  productId: prod._id,
                  productName: prod.name,
                  type: 'refund_restock',
                  quantityDelta: unrefundedQty,
                  quantityBefore: prod.quantity - unrefundedQty,
                  quantityAfter: prod.quantity,
                  unitCost: item.unitCost,
                  totalCostValue: roundETB(unrefundedQty * item.unitCost),
                  referenceModel: 'Sale',
                  referenceId: doc._id,
                  reason: `Cancelled sale ${doc.receiptNumber}: ${reason}`,
                  businessDate,
                  recordedBy: req.user._id,
                },
              ],
              qOpt
            );
          }
        }
      }

      await SaleItem.updateMany({ saleId: doc._id }, { $set: { status: 'cancelled' } }, qOpt);
      await Payment.updateMany({ saleId: doc._id }, { $set: { status: 'cancelled' } }, qOpt);
      await Commission.updateMany(
        { saleId: doc._id },
        [
          {
            $set: {
              reversedAmount: { $subtract: ['$earnedAmount', '$paidAmount'] },
              unpaidAmount: 0,
              status: 'reversed',
            },
          },
        ],
        qOpt
      );

      doc.status = 'cancelled';
      doc.cancelledAt = new Date();
      doc.cancelledBy = req.user._id;
      doc.cancelReason = String(reason).trim();
      await doc.save(qOpt);

      await createNotification({
        businessId: req.businessId,
        recipientRole: 'ADMIN',
        type: 'cancelled_transaction',
        severity: 'warning',
        title: 'Transaction Cancelled',
        message: `Sale ${doc.receiptNumber} (${doc.totalAmount} ETB) was cancelled by ${req.user.fullName}. Reason: ${reason}`,
        referenceModel: 'Sale',
        referenceId: doc._id,
        session,
      });

      await logAudit({
        businessId: req.businessId,
        req,
        action: 'SALE_CANCELLED',
        entity: 'Sale',
        entityId: doc._id,
        details: { receiptNumber: doc.receiptNumber, reason },
        session,
      });

      return doc;
    });

    res.json({ success: true, message: 'Sale cancelled, stock restored, and commissions reversed.', sale });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createSale,
  syncOfflineSales,
  listSales,
  getSaleDetail,
  refundSale,
  cancelSale,
};
