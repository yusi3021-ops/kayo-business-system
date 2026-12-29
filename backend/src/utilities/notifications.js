const { Notification, StockPurchase, Business } = require('../models');

async function createNotification({
  businessId,
  recipientRole = 'ADMIN',
  recipientUserId = null,
  type,
  severity = 'info',
  title,
  message,
  referenceModel = '',
  referenceId = null,
  session = null,
}) {
  try {
    const doc = {
      businessId,
      recipientRole,
      recipientUserId,
      type,
      severity,
      title,
      message,
      referenceModel,
      referenceId,
    };
    if (session) {
      await Notification.create([doc], { session });
    } else {
      await Notification.create(doc);
    }
  } catch (err) {
    console.error('[NOTIFICATION ERROR]', err.message);
  }
}

async function checkProductStockAlert(product, session = null) {
  if (!product) return;
  if (product.quantity <= 0) {
    await createNotification({
      businessId: product.businessId,
      recipientRole: 'ADMIN',
      type: 'out_of_stock',
      severity: 'danger',
      title: 'Out of Stock Alert',
      message: `${product.name} (${product.productCode}) is completely out of stock (0 remaining).`,
      referenceModel: 'Product',
      referenceId: product._id,
      session,
    });
    await createNotification({
      businessId: product.businessId,
      recipientRole: 'STOCK_MANAGER',
      type: 'out_of_stock',
      severity: 'danger',
      title: 'Out of Stock Alert',
      message: `${product.name} (${product.productCode}) is out of stock.`,
      referenceModel: 'Product',
      referenceId: product._id,
      session,
    });
  } else if (product.quantity <= product.minQuantity) {
    await createNotification({
      businessId: product.businessId,
      recipientRole: 'ADMIN',
      type: 'low_stock',
      severity: 'warning',
      title: 'Low Stock Alert',
      message: `${product.name} (${product.productCode}) is low: ${product.quantity} left (min: ${product.minQuantity}).`,
      referenceModel: 'Product',
      referenceId: product._id,
      session,
    });
    await createNotification({
      businessId: product.businessId,
      recipientRole: 'STOCK_MANAGER',
      type: 'low_stock',
      severity: 'warning',
      title: 'Low Stock Alert',
      message: `${product.name} (${product.productCode}) is low: ${product.quantity} left (min: ${product.minQuantity}).`,
      referenceModel: 'Product',
      referenceId: product._id,
      session,
    });
  }
}

/**
 * Checks supplier payables for upcoming due dates and overdue balances.
 * Safe to run repeatedly — sends at most one reminder per 24h per payable.
 */
async function scanSupplierPayableReminders(businessId = null) {
  const query = businessId ? { _id: businessId, status: 'active' } : { status: 'active' };
  const businesses = await Business.find(query).lean();
  const now = new Date();
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  for (const biz of businesses) {
    const reminderDays = typeof biz.supplierReminderDays === 'number' ? biz.supplierReminderDays : 3;
    const reminderHorizon = new Date(now.getTime() + reminderDays * 24 * 60 * 60 * 1000);

    const payables = await StockPurchase.find({
      businessId: biz._id,
      paymentStatus: { $in: ['unpaid', 'partially_paid'] },
      outstandingAmount: { $gt: 0 },
      dueDate: { $ne: null, $lte: reminderHorizon },
    });

    for (const p of payables) {
      const isOverdue = p.dueDate < now;
      if (isOverdue) {
        if (!p.lastOverdueAlertAt || p.lastOverdueAlertAt < oneDayAgo) {
          await createNotification({
            businessId: biz._id,
            recipientRole: 'ADMIN',
            type: 'supplier_overdue',
            severity: 'danger',
            title: 'Overdue Supplier Payment',
            message: `Payable ${p.purchaseNumber} to ${p.supplierName} (${p.outstandingAmount.toLocaleString()} ETB) was due on ${p.dueDate.toISOString().slice(0, 10)}.`,
            referenceModel: 'StockPurchase',
            referenceId: p._id,
          });
          p.lastOverdueAlertAt = now;
          await p.save();
        }
      } else {
        if (!p.lastReminderSentAt || p.lastReminderSentAt < oneDayAgo) {
          await createNotification({
            businessId: biz._id,
            recipientRole: 'ADMIN',
            type: 'supplier_due_soon',
            severity: 'warning',
            title: 'Supplier Payment Due Soon',
            message: `Payable ${p.purchaseNumber} to ${p.supplierName} (${p.outstandingAmount.toLocaleString()} ETB) is due on ${p.dueDate.toISOString().slice(0, 10)}.`,
            referenceModel: 'StockPurchase',
            referenceId: p._id,
          });
          p.lastReminderSentAt = now;
          await p.save();
        }
      }
    }
  }
}

module.exports = {
  createNotification,
  checkProductStockAlert,
  scanSupplierPayableReminders,
};
