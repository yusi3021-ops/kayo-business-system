const {
  Product,
  ProductPrice,
  Supplier,
  StockPurchase,
  StockPurchaseItem,
  SupplierPayment,
  InventoryMovement,
} = require('../models');
const { runInTransaction } = require('../config/db');
const { saveBufferToGridFS } = require('../config/storage');
const { getBusinessDateForTimestamp, getPeriodBounds } = require('../utilities/businessDay');
const { calculateWeightedAverageCost, roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');
const { createNotification, checkProductStockAlert } = require('../utilities/notifications');

async function generatePurchaseNumber(businessId) {
  const count = await StockPurchase.countDocuments({ businessId });
  return `PO-${String(count + 1).padStart(5, '0')}`;
}

/**
 * Add stock purchase:
 * (1) Adds quantity to inventory atomically
 * (2) Saves permanent purchase & line item records
 * (3) Updates weighted-average inventory valuation & creates FIFO lot
 * (4) Updates product cost history
 * (5) Records append-only inventory movement
 * (6) Checks stock alert levels
 * (7) Tracks supplier payable status & due date (separate from operating expenses!)
 */
async function createStockPurchase(req, res, next) {
  try {
    const {
      productId,
      quantity,
      buyingPricePerUnit,
      additionalCost = 0,
      supplierId = null,
      supplierName = '',
      paymentStatus = 'paid',
      paidAmount,
      dueDate = null,
      paymentMethod = 'cash',
      purchaseDate,
      notes = '',
    } = req.body;

    const qty = Math.floor(Number(quantity));
    const unitBuy = roundETB(Math.max(0, Number(buyingPricePerUnit) || 0));
    const extra = roundETB(Math.max(0, Number(additionalCost) || 0));

    if (!productId || !Number.isFinite(qty) || qty < 1) {
      return res.status(400).json({ success: false, message: 'Valid product and positive quantity are required.' });
    }
    if (!['paid', 'partially_paid', 'unpaid'].includes(paymentStatus)) {
      return res.status(400).json({ success: false, message: 'Invalid payment status.' });
    }

    let invoiceFileId = null;
    if (req.file) {
      const saved = await saveBufferToGridFS({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        metadata: { businessId: String(req.businessId), kind: 'purchase_invoice' },
      });
      invoiceFileId = saved.fileId;
    }

    const pDate = purchaseDate ? new Date(purchaseDate) : new Date();
    const businessDate = getBusinessDateForTimestamp(pDate, req.business.businessDayStart);

    const result = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const product = await Product.findOne({ _id: productId, businessId: req.businessId }, null, qOpt);
      if (!product) {
        throw Object.assign(new Error('Product not found.'), { statusCode: 404 });
      }

      let resolvedSupplierName = supplierName || 'General Supplier';
      let resolvedSupplierId = null;
      if (supplierId) {
        const sup = await Supplier.findOne({ _id: supplierId, businessId: req.businessId }, null, qOpt);
        if (sup) {
          resolvedSupplierId = sup._id;
          resolvedSupplierName = sup.name;
        }
      }

      const calc = calculateWeightedAverageCost({
        existingQty: product.quantity,
        existingAvgCost: product.weightedAvgCost,
        purchasedQty: qty,
        buyingPricePerUnit: unitBuy,
        additionalCost: extra,
      });

      let actualPaid = calc.totalPurchaseCost;
      if (paymentStatus === 'unpaid') actualPaid = 0;
      else if (paymentStatus === 'partially_paid') {
        actualPaid = roundETB(Math.max(0, Math.min(calc.totalPurchaseCost, Number(paidAmount) || 0)));
      }
      const outstanding = roundETB(Math.max(0, calc.totalPurchaseCost - actualPaid));
      const finalStatus =
        outstanding <= 0 ? 'paid' : actualPaid > 0 ? 'partially_paid' : 'unpaid';

      const purchaseNumber = await generatePurchaseNumber(req.businessId);
      const qtyBefore = product.quantity;

      const [purchase] = await StockPurchase.create(
        [
          {
            businessId: req.businessId,
            purchaseNumber,
            supplierId: resolvedSupplierId,
            supplierName: resolvedSupplierName,
            productId: product._id,
            productName: product.name,
            quantity: qty,
            buyingPricePerUnit: unitBuy,
            merchandiseCost: calc.merchandiseCost,
            additionalCost: calc.additionalCost,
            totalPurchaseCost: calc.totalPurchaseCost,
            landedUnitCost: calc.landedUnitCost,
            paymentStatus: finalStatus,
            paidAmount: actualPaid,
            outstandingAmount: outstanding,
            dueDate: dueDate ? new Date(dueDate) : null,
            paymentMethod: finalStatus === 'unpaid' ? 'credit' : paymentMethod,
            purchaseDate: pDate,
            businessDate,
            invoiceFileId,
            notes: String(notes).trim(),
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      await StockPurchaseItem.create(
        [
          {
            businessId: req.businessId,
            stockPurchaseId: purchase._id,
            productId: product._id,
            productName: product.name,
            quantity: qty,
            buyingPricePerUnit: unitBuy,
            additionalCostShare: calc.additionalCost,
            landedUnitCost: calc.landedUnitCost,
            totalCost: calc.totalPurchaseCost,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      // Update inventory quantity & valuation
      product.quantity = calc.newQty;
      product.buyingPrice = unitBuy;
      product.weightedAvgCost = calc.newWeightedAvgCost;
      product.updatedBy = req.user._id;
      await product.save(qOpt);

      // Cost history & FIFO lot
      await ProductPrice.create(
        [
          {
            businessId: req.businessId,
            productId: product._id,
            type: 'purchase_lot',
            buyingPrice: unitBuy,
            landedUnitCost: calc.landedUnitCost,
            sellingPrice: product.sellingPrice,
            commissionRate: product.commissionRate,
            originalLotQty: qty,
            remainingLotQty: qty,
            stockPurchaseId: purchase._id,
            note: `Stock purchase ${purchaseNumber} (${qty} units @ ${unitBuy} ETB)`,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      // Append-only inventory movement
      await InventoryMovement.create(
        [
          {
            businessId: req.businessId,
            productId: product._id,
            productName: product.name,
            type: 'purchase',
            quantityDelta: qty,
            quantityBefore: qtyBefore,
            quantityAfter: product.quantity,
            unitCost: calc.landedUnitCost,
            totalCostValue: calc.totalPurchaseCost,
            referenceModel: 'StockPurchase',
            referenceId: purchase._id,
            reason: `Purchase ${purchaseNumber} from ${resolvedSupplierName}`,
            businessDate,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      // If paid at purchase time, record initial supplier payment entry
      if (actualPaid > 0 && paymentMethod !== 'credit') {
        await SupplierPayment.create(
          [
            {
              businessId: req.businessId,
              stockPurchaseId: purchase._id,
              supplierId: resolvedSupplierId,
              supplierName: resolvedSupplierName,
              amount: actualPaid,
              paymentMethod,
              reference: `${purchaseNumber}-INIT`,
              notes: 'Payment at purchase creation',
              paidAt: pDate,
              businessDate,
              recordedBy: req.user._id,
            },
          ],
          qOpt
        );
      }

      await checkProductStockAlert(product, session);
      await logAudit({
        businessId: req.businessId,
        req,
        action: 'STOCK_PURCHASE_CREATED',
        entity: 'StockPurchase',
        entityId: purchase._id,
        details: {
          purchaseNumber,
          product: product.name,
          quantity: qty,
          totalPurchaseCost: calc.totalPurchaseCost,
          paymentStatus: finalStatus,
          outstanding,
        },
        session,
      });

      return { purchase, product };
    });

    res.status(201).json({
      success: true,
      message: `Added ${qty} units to ${result.product.name}.`,
      purchase: result.purchase,
      product: {
        _id: result.product._id,
        name: result.product.name,
        quantity: result.product.quantity,
        ...(req.user.role === 'ADMIN' ? { weightedAvgCost: result.product.weightedAvgCost } : {}),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function listStockPurchases(req, res, next) {
  try {
    const { period, date, startDate, endDate, productId, supplierId, paymentStatus } = req.query;
    const filter = { businessId: req.businessId };
    if (productId) filter.productId = productId;
    if (supplierId) filter.supplierId = supplierId;
    if (paymentStatus && ['paid', 'partially_paid', 'unpaid'].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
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

    const purchases = await StockPurchase.find(filter)
      .sort({ purchaseDate: -1 })
      .populate('recordedBy', 'fullName role')
      .lean();

    const isAdmin = req.user.role === 'ADMIN';
    const sanitized = purchases.map((p) => {
      const row = {
        ...p,
        invoiceUrl: p.invoiceFileId ? `/api/files/${p.invoiceFileId}` : null,
      };
      if (!isAdmin) {
        delete row.paymentStatus;
        delete row.paidAmount;
        delete row.outstandingAmount;
      }
      return row;
    });

    res.json({
      success: true,
      purchases: sanitized,
      count: sanitized.length,
      totalCost: isAdmin ? roundETB(purchases.reduce((s, p) => s + p.totalPurchaseCost, 0)) : undefined,
      totalOutstanding: isAdmin ? roundETB(purchases.reduce((s, p) => s + p.outstandingAmount, 0)) : undefined,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Record a supplier payment against an unpaid or partially_paid stock purchase.
 * Reduces outstanding payable and cash/bank balance; logged in audit trail.
 */
async function recordSupplierPayment(req, res, next) {
  try {
    const { id } = req.params;
    const { amount, paymentMethod = 'cash', reference = '', notes = '' } = req.body;
    const payAmt = roundETB(Number(amount));
    if (!Number.isFinite(payAmt) || payAmt <= 0) {
      return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero.' });
    }

    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    const result = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const purchase = await StockPurchase.findOne({ _id: id, businessId: req.businessId }, null, qOpt);
      if (!purchase) throw Object.assign(new Error('Stock purchase not found.'), { statusCode: 404 });
      if (purchase.outstandingAmount <= 0) {
        throw Object.assign(new Error('This payable is already fully paid.'), { statusCode: 400 });
      }
      if (payAmt > purchase.outstandingAmount) {
        throw Object.assign(
          new Error(`Payment exceeds outstanding balance (${purchase.outstandingAmount} ETB).`),
          { statusCode: 400 }
        );
      }

      const [payment] = await SupplierPayment.create(
        [
          {
            businessId: req.businessId,
            stockPurchaseId: purchase._id,
            supplierId: purchase.supplierId,
            supplierName: purchase.supplierName,
            amount: payAmt,
            paymentMethod,
            reference: String(reference).trim(),
            notes: String(notes).trim(),
            paidAt: new Date(),
            businessDate,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      purchase.paidAmount = roundETB(purchase.paidAmount + payAmt);
      purchase.outstandingAmount = roundETB(Math.max(0, purchase.totalPurchaseCost - purchase.paidAmount));
      purchase.paymentStatus = purchase.outstandingAmount <= 0 ? 'paid' : 'partially_paid';
      await purchase.save(qOpt);

      await logAudit({
        businessId: req.businessId,
        req,
        action: 'SUPPLIER_PAYMENT_RECORDED',
        entity: 'StockPurchase',
        entityId: purchase._id,
        details: {
          purchaseNumber: purchase.purchaseNumber,
          supplierName: purchase.supplierName,
          amount: payAmt,
          paymentMethod,
          remainingOutstanding: purchase.outstandingAmount,
        },
        session,
      });

      return { purchase, payment };
    });

    res.status(201).json({ success: true, message: 'Supplier payment recorded.', ...result });
  } catch (err) {
    next(err);
  }
}

async function updatePayableDueDate(req, res, next) {
  try {
    const { dueDate } = req.body;
    const purchase = await StockPurchase.findOneAndUpdate(
      { _id: req.params.id, businessId: req.businessId },
      { $set: { dueDate: dueDate ? new Date(dueDate) : null } },
      { new: true }
    );
    if (!purchase) return res.status(404).json({ success: false, message: 'Stock purchase not found.' });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'SUPPLIER_DUE_DATE_UPDATED',
      entity: 'StockPurchase',
      entityId: purchase._id,
      details: { purchaseNumber: purchase.purchaseNumber, dueDate: purchase.dueDate },
    });

    res.json({ success: true, purchase });
  } catch (err) {
    next(err);
  }
}

/**
 * Record stock adjustment (damage, missing, adjustment_in, adjustment_out).
 * Atomic conditional update prevents stock from EVER going negative.
 */
async function createStockAdjustment(req, res, next) {
  try {
    const { productId, type, quantity, reason = '' } = req.body;
    const allowedTypes = ['damage', 'missing', 'adjustment_in', 'adjustment_out'];
    if (!productId || !allowedTypes.includes(type)) {
      return res.status(400).json({ success: false, message: 'Valid productId and adjustment type required.' });
    }
    const qty = Math.floor(Number(quantity));
    if (!Number.isFinite(qty) || qty < 1) {
      return res.status(400).json({ success: false, message: 'Quantity must be at least 1.' });
    }
    if (!String(reason).trim()) {
      return res.status(400).json({ success: false, message: 'A reason is required for stock adjustments.' });
    }

    const isDecrement = type !== 'adjustment_in';
    const delta = isDecrement ? -qty : qty;
    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    const result = await runInTransaction(async (session) => {
      const qOpt = session ? { session } : {};
      const filter = { _id: productId, businessId: req.businessId };
      if (isDecrement) filter.quantity = { $gte: qty };

      const beforeDoc = await Product.findOne({ _id: productId, businessId: req.businessId }, null, qOpt);
      if (!beforeDoc) throw Object.assign(new Error('Product not found.'), { statusCode: 404 });

      const updated = await Product.findOneAndUpdate(
        filter,
        { $inc: { quantity: delta }, $set: { updatedBy: req.user._id } },
        { new: true, ...qOpt }
      );
      if (!updated) {
        throw Object.assign(
          new Error(`Insufficient stock for adjustment. Available: ${beforeDoc.quantity}.`),
          { statusCode: 400 }
        );
      }

      const [movement] = await InventoryMovement.create(
        [
          {
            businessId: req.businessId,
            productId: updated._id,
            productName: updated.name,
            type,
            quantityDelta: delta,
            quantityBefore: updated.quantity - delta,
            quantityAfter: updated.quantity,
            unitCost: updated.weightedAvgCost,
            totalCostValue: roundETB(Math.abs(delta) * updated.weightedAvgCost),
            referenceModel: 'ManualAdjustment',
            reason: String(reason).trim(),
            businessDate,
            recordedBy: req.user._id,
          },
        ],
        qOpt
      );

      await createNotification({
        businessId: req.businessId,
        recipientRole: 'ADMIN',
        type: 'stock_adjustment',
        severity: isDecrement ? 'warning' : 'info',
        title: `Stock Adjustment (${type.replace('_', ' ')})`,
        message: `${req.user.fullName} recorded ${delta} units for ${updated.name}. Reason: ${reason}`,
        referenceModel: 'InventoryMovement',
        referenceId: movement._id,
        session,
      });

      await checkProductStockAlert(updated, session);
      await logAudit({
        businessId: req.businessId,
        req,
        action: 'STOCK_ADJUSTED',
        entity: 'Product',
        entityId: updated._id,
        details: { type, delta, reason, newQty: updated.quantity },
        session,
      });

      return { movement, product: updated };
    });

    res.status(201).json({ success: true, message: 'Stock adjustment recorded.', ...result });
  } catch (err) {
    next(err);
  }
}

async function listInventoryMovements(req, res, next) {
  try {
    const { productId, type, limit = 100 } = req.query;
    const filter = { businessId: req.businessId };
    if (productId) filter.productId = productId;
    if (type) filter.type = type;

    const movements = await InventoryMovement.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(500, Number(limit) || 100))
      .populate('recordedBy', 'fullName role')
      .lean();

    res.json({ success: true, movements });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createStockPurchase,
  listStockPurchases,
  recordSupplierPayment,
  updatePayableDueDate,
  createStockAdjustment,
  listInventoryMovements,
};
