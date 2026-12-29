const { Supplier, StockPurchase, SupplierPayment } = require('../models');
const { roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');

async function listSuppliers(req, res, next) {
  try {
    const suppliers = await Supplier.find({ businessId: req.businessId }).sort({ name: 1 }).lean();

    // Only Admin receives payables financial breakdown
    if (req.user.role === 'ADMIN') {
      const payables = await StockPurchase.aggregate([
        { $match: { businessId: req.businessId, paymentStatus: { $in: ['unpaid', 'partially_paid'] }, outstandingAmount: { $gt: 0 } } },
        {
          $group: {
            _id: '$supplierId',
            totalPayable: { $sum: '$outstandingAmount' },
            count: { $sum: 1 },
          },
        },
      ]);
      const pMap = new Map(payables.map((p) => [String(p._id), p]));
      const enriched = suppliers.map((s) => ({
        ...s,
        outstandingPayable: roundETB(pMap.get(String(s._id))?.totalPayable || 0),
        openInvoicesCount: pMap.get(String(s._id))?.count || 0,
      }));
      return res.json({ success: true, suppliers: enriched });
    }

    res.json({ success: true, suppliers });
  } catch (err) {
    next(err);
  }
}

async function createSupplier(req, res, next) {
  try {
    const { name, contactPerson = '', phone = '', email = '', address = '', notes = '' } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Supplier name is required.' });
    }
    const supplier = await Supplier.create({
      businessId: req.businessId,
      name: String(name).trim(),
      contactPerson: String(contactPerson).trim(),
      phone: String(phone).trim(),
      email: String(email).trim().toLowerCase(),
      address: String(address).trim(),
      notes: String(notes).trim(),
      createdBy: req.user._id,
    });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'SUPPLIER_CREATED',
      entity: 'Supplier',
      entityId: supplier._id,
      details: { name: supplier.name },
    });

    res.status(201).json({ success: true, supplier });
  } catch (err) {
    next(err);
  }
}

async function updateSupplier(req, res, next) {
  try {
    const supplier = await Supplier.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!supplier) return res.status(404).json({ success: false, message: 'Supplier not found.' });

    const { name, contactPerson, phone, email, address, notes, status } = req.body;
    if (name) supplier.name = String(name).trim();
    if (typeof contactPerson === 'string') supplier.contactPerson = contactPerson.trim();
    if (typeof phone === 'string') supplier.phone = phone.trim();
    if (typeof email === 'string') supplier.email = email.trim().toLowerCase();
    if (typeof address === 'string') supplier.address = address.trim();
    if (typeof notes === 'string') supplier.notes = notes.trim();
    if (status && ['active', 'inactive'].includes(status)) supplier.status = status;
    supplier.updatedBy = req.user._id;
    await supplier.save();

    res.json({ success: true, supplier });
  } catch (err) {
    next(err);
  }
}

async function getPayablesOverview(req, res, next) {
  try {
    const now = new Date();
    const soon = new Date(now.getTime() + (req.business.supplierReminderDays || 3) * 86400000);

    const openPayables = await StockPurchase.find({
      businessId: req.businessId,
      paymentStatus: { $in: ['unpaid', 'partially_paid'] },
      outstandingAmount: { $gt: 0 },
    })
      .sort({ dueDate: 1, purchaseDate: -1 })
      .lean();

    let totalPayable = 0;
    let overdueAmount = 0;
    let dueSoonAmount = 0;
    const bySupplierMap = new Map();

    for (const p of openPayables) {
      totalPayable += p.outstandingAmount;
      const isOverdue = p.dueDate && p.dueDate < now;
      const isDueSoon = p.dueDate && p.dueDate >= now && p.dueDate <= soon;
      if (isOverdue) overdueAmount += p.outstandingAmount;
      if (isDueSoon) dueSoonAmount += p.outstandingAmount;

      const sKey = p.supplierName || 'General Supplier';
      const prev = bySupplierMap.get(sKey) || { supplierName: sKey, supplierId: p.supplierId, totalOutstanding: 0, overdue: 0, count: 0 };
      prev.totalOutstanding = roundETB(prev.totalOutstanding + p.outstandingAmount);
      if (isOverdue) prev.overdue = roundETB(prev.overdue + p.outstandingAmount);
      prev.count += 1;
      bySupplierMap.set(sKey, prev);
    }

    const recentPayments = await SupplierPayment.find({ businessId: req.businessId })
      .sort({ paidAt: -1 })
      .limit(25)
      .populate('recordedBy', 'fullName')
      .lean();

    res.json({
      success: true,
      summary: {
        totalPayable: roundETB(totalPayable),
        overdueAmount: roundETB(overdueAmount),
        dueSoonAmount: roundETB(dueSoonAmount),
        openCount: openPayables.length,
      },
      bySupplier: Array.from(bySupplierMap.values()).sort((a, b) => b.totalOutstanding - a.totalOutstanding),
      openPayables: openPayables.map((p) => ({
        ...p,
        isOverdue: Boolean(p.dueDate && p.dueDate < now),
        isDueSoon: Boolean(p.dueDate && p.dueDate >= now && p.dueDate <= soon),
      })),
      recentPayments,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listSuppliers,
  createSupplier,
  updateSupplier,
  getPayablesOverview,
};
