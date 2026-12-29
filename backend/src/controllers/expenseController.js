const { Expense, ExpenseCategory } = require('../models');
const { saveBufferToGridFS } = require('../config/storage');
const { getBusinessDateForTimestamp, getPeriodBounds } = require('../utilities/businessDay');
const { roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');
const { createNotification } = require('../utilities/notifications');

async function listExpenseCategories(req, res, next) {
  try {
    const categories = await ExpenseCategory.find({ businessId: req.businessId, status: 'active' }).sort({ name: 1 }).lean();
    res.json({ success: true, categories });
  } catch (err) {
    next(err);
  }
}

async function createExpenseCategory(req, res, next) {
  try {
    const { name } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }
    const cat = await ExpenseCategory.create({
      businessId: req.businessId,
      name: String(name).trim(),
      isDefault: false,
      createdBy: req.user._id,
    });
    res.status(201).json({ success: true, category: cat });
  } catch (err) {
    next(err);
  }
}

async function updateExpenseCategory(req, res, next) {
  try {
    const { name, status } = req.body;
    const cat = await ExpenseCategory.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!cat) return res.status(404).json({ success: false, message: 'Expense category not found.' });
    if (name) cat.name = String(name).trim();
    if (status && ['active', 'archived'].includes(status)) cat.status = status;
    await cat.save();
    res.json({ success: true, category: cat });
  } catch (err) {
    next(err);
  }
}

async function listExpenses(req, res, next) {
  try {
    const { period, date, startDate, endDate, categoryId, approvalStatus, userId } = req.query;
    const filter = { businessId: req.businessId };

    if (req.user.role !== 'ADMIN') {
      filter.recordedBy = req.user._id;
    } else if (userId) {
      filter.recordedBy = userId;
    }

    if (categoryId) filter.categoryId = categoryId;
    if (approvalStatus && ['approved', 'pending', 'rejected'].includes(approvalStatus)) {
      filter.approvalStatus = approvalStatus;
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

    const expenses = await Expense.find(filter)
      .sort({ expenseDate: -1 })
      .populate('recordedBy', 'fullName role username')
      .lean();

    const approvedTotal = roundETB(expenses.filter((e) => e.approvalStatus === 'approved').reduce((s, e) => s + e.amount, 0));
    const pendingTotal = roundETB(expenses.filter((e) => e.approvalStatus === 'pending').reduce((s, e) => s + e.amount, 0));

    res.json({
      success: true,
      expenses: expenses.map((e) => ({
        ...e,
        receiptUrl: e.receiptFileId ? `/api/files/${e.receiptFileId}` : null,
      })),
      summary: { approvedTotal, pendingTotal, count: expenses.length },
    });
  } catch (err) {
    next(err);
  }
}

async function createExpense(req, res, next) {
  try {
    const { title, categoryId, amount, description = '', paymentMethod = 'cash', expenseDate } = req.body;
    const amt = roundETB(Number(amount));
    if (!title || !categoryId || !Number.isFinite(amt) || amt <= 0) {
      return res.status(400).json({ success: false, message: 'Title, category, and positive amount are required.' });
    }

    const cat = await ExpenseCategory.findOne({ _id: categoryId, businessId: req.businessId });
    if (!cat) return res.status(400).json({ success: false, message: 'Expense category not found.' });

    let receiptFileId = null;
    if (req.file) {
      const saved = await saveBufferToGridFS({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        metadata: { businessId: String(req.businessId), kind: 'expense_receipt' },
      });
      receiptFileId = saved.fileId;
    }

    const eDate = expenseDate ? new Date(expenseDate) : new Date();
    const businessDate = getBusinessDateForTimestamp(eDate, req.business.businessDayStart);
    const isAdmin = req.user.role === 'ADMIN';

    const expense = await Expense.create({
      businessId: req.businessId,
      title: String(title).trim(),
      categoryId: cat._id,
      categoryName: cat.name,
      amount: amt,
      description: String(description).trim(),
      paymentMethod: ['cash', 'bank_transfer', 'mobile_payment'].includes(paymentMethod) ? paymentMethod : 'cash',
      receiptFileId,
      approvalStatus: isAdmin ? 'approved' : 'pending',
      approvedBy: isAdmin ? req.user._id : null,
      approvedAt: isAdmin ? new Date() : null,
      expenseDate: eDate,
      businessDate,
      recordedBy: req.user._id,
      recordedByRole: req.user.role,
    });

    if (!isAdmin) {
      await createNotification({
        businessId: req.businessId,
        recipientRole: 'ADMIN',
        type: 'expense_pending',
        severity: 'info',
        title: 'Expense Pending Approval',
        message: `${req.user.fullName} submitted "${expense.title}" (${amt} ETB) under ${cat.name}.`,
        referenceModel: 'Expense',
        referenceId: expense._id,
      });
    }

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'EXPENSE_CREATED',
      entity: 'Expense',
      entityId: expense._id,
      details: { title: expense.title, category: cat.name, amount: amt, status: expense.approvalStatus },
    });

    res.status(201).json({ success: true, expense });
  } catch (err) {
    next(err);
  }
}

async function reviewExpense(req, res, next) {
  try {
    const { status, rejectionReason = '' } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be approved or rejected.' });
    }
    const expense = await Expense.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!expense) return res.status(404).json({ success: false, message: 'Expense not found.' });

    expense.approvalStatus = status;
    expense.approvedBy = req.user._id;
    expense.approvedAt = new Date();
    expense.rejectionReason = status === 'rejected' ? String(rejectionReason).trim() : '';
    await expense.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: `EXPENSE_${status.toUpperCase()}`,
      entity: 'Expense',
      entityId: expense._id,
      details: { title: expense.title, amount: expense.amount, rejectionReason },
    });

    res.json({ success: true, message: `Expense ${status}.`, expense });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listExpenseCategories,
  createExpenseCategory,
  updateExpenseCategory,
  listExpenses,
  createExpense,
  reviewExpense,
};
