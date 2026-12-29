const { Category, Product } = require('../models');
const { logAudit } = require('../utilities/audit');

async function listCategories(req, res, next) {
  try {
    const includeArchived = req.query.includeArchived === 'true';
    const filter = { businessId: req.businessId };
    if (!includeArchived) filter.status = 'active';

    const categories = await Category.find(filter).sort({ name: 1 }).lean();
    const counts = await Product.aggregate([
      { $match: { businessId: req.businessId } },
      { $group: { _id: '$categoryId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

    res.json({
      success: true,
      categories: categories.map((c) => ({ ...c, productCount: countMap.get(String(c._id)) || 0 })),
    });
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const { name, description = '', parentId = null } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }

    const category = await Category.create({
      businessId: req.businessId,
      name: String(name).trim(),
      description: String(description).trim(),
      parentId: parentId || null,
      createdBy: req.user._id,
    });

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'CATEGORY_CREATED',
      entity: 'Category',
      entityId: category._id,
      details: { name: category.name },
    });

    res.status(201).json({ success: true, category });
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const { id } = req.params;
    const { name, description, parentId, status } = req.body;
    const cat = await Category.findOne({ _id: id, businessId: req.businessId });
    if (!cat) return res.status(404).json({ success: false, message: 'Category not found.' });

    if (name) cat.name = String(name).trim();
    if (typeof description === 'string') cat.description = description.trim();
    if (typeof parentId !== 'undefined') cat.parentId = parentId || null;
    if (status && ['active', 'archived'].includes(status)) cat.status = status;
    cat.updatedBy = req.user._id;
    await cat.save();

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'CATEGORY_UPDATED',
      entity: 'Category',
      entityId: cat._id,
      details: { name: cat.name, status: cat.status },
    });

    res.json({ success: true, category: cat });
  } catch (err) {
    next(err);
  }
}

module.exports = { listCategories, createCategory, updateCategory };
