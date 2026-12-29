const { Product, Category, ProductPrice, InventoryMovement } = require('../models');
const { saveBufferToGridFS } = require('../config/storage');
const { getBusinessDateForTimestamp } = require('../utilities/businessDay');
const { roundETB } = require('../utilities/accounting');
const { logAudit } = require('../utilities/audit');
const { checkProductStockAlert } = require('../utilities/notifications');

async function generateProductCode(businessId) {
  const count = await Product.countDocuments({ businessId });
  return `PRD-${String(count + 1).padStart(4, '0')}`;
}

/**
 * Strips restricted fields based on user role & permissions!
 * - Cashiers without `products.stock.view` never receive `quantity` or `minQuantity`.
 * - Cashiers & Stock Managers NEVER receive buyingPrice / weightedAvgCost unless Admin (or stock manager with inventory.add_stock when buying).
 */
function sanitizeProductForUser(p, req) {
  const isAdmin = req.user.role === 'ADMIN';
  const canViewStock = isAdmin || req.hasPermission('products.stock.view') || req.hasPermission('inventory.view');
  const canViewCommissionRate = isAdmin || req.hasPermission('commission.rate.view');

  const out = {
    _id: p._id,
    productCode: p.productCode,
    name: p.name,
    categoryId: p.categoryId,
    categoryName: p.categoryId?.name || p.categoryName || '',
    imageUrl: p.imageFileId ? `/api/files/${p.imageFileId}` : p.imageUrl || null,
    imageFileId: p.imageFileId || null,
    sellingPrice: p.sellingPrice,
    barcode: p.barcode || '',
    description: p.description || '',
    status: p.status,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };

  if (canViewStock) {
    out.quantity = p.quantity;
    out.minQuantity = p.minQuantity;
    out.stockStatus = p.quantity <= 0 ? 'out_of_stock' : p.quantity <= p.minQuantity ? 'low_stock' : 'in_stock';
  }
  if (isAdmin) {
    out.buyingPrice = p.buyingPrice;
    out.weightedAvgCost = p.weightedAvgCost;
    out.inventoryValue = roundETB(p.quantity * p.weightedAvgCost);
  } else if (req.user.role === 'STOCK_MANAGER' && req.hasPermission('inventory.add_stock')) {
    out.buyingPrice = p.buyingPrice;
  }
  if (canViewCommissionRate) {
    out.commissionRate = p.commissionRate;
    out.useProductCommissionRate = p.useProductCommissionRate;
  }
  return out;
}

async function listProducts(req, res, next) {
  try {
    const { search, categoryId, status, stockFilter } = req.query;
    const filter = { businessId: req.businessId };

    if (req.user.role === 'CASHIER') {
      filter.status = 'active';
    } else if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    if (categoryId) filter.categoryId = categoryId;
    if (search) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: rx }, { productCode: rx }, { barcode: rx }];
    }

    let products = await Product.find(filter).populate('categoryId', 'name').sort({ createdAt: -1 }).lean();

    if (stockFilter === 'low' && (req.user.role === 'ADMIN' || req.hasPermission('inventory.view'))) {
      products = products.filter((p) => p.quantity > 0 && p.quantity <= p.minQuantity);
    } else if (stockFilter === 'out' && (req.user.role === 'ADMIN' || req.hasPermission('inventory.view'))) {
      products = products.filter((p) => p.quantity <= 0);
    }

    res.json({
      success: true,
      products: products.map((p) => sanitizeProductForUser(p, req)),
    });
  } catch (err) {
    next(err);
  }
}

async function getProduct(req, res, next) {
  try {
    const product = await Product.findOne({ _id: req.params.id, businessId: req.businessId })
      .populate('categoryId', 'name')
      .lean();
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });

    const data = sanitizeProductForUser(product, req);
    if (req.user.role === 'ADMIN') {
      data.priceHistory = await ProductPrice.find({ businessId: req.businessId, productId: product._id })
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('recordedBy', 'fullName role')
        .lean();
    }
    res.json({ success: true, product: data });
  } catch (err) {
    next(err);
  }
}

async function createProduct(req, res, next) {
  try {
    const {
      name,
      categoryId,
      buyingPrice,
      sellingPrice,
      quantity = 0,
      minQuantity = 5,
      commissionRate = 0,
      useProductCommissionRate = false,
      barcode = '',
      description = '',
      productCode,
    } = req.body;

    if (!name || !categoryId || typeof buyingPrice === 'undefined' || typeof sellingPrice === 'undefined') {
      return res.status(400).json({ success: false, message: 'Name, category, buying price, and selling price are required.' });
    }

    const cat = await Category.findOne({ _id: categoryId, businessId: req.businessId });
    if (!cat) return res.status(400).json({ success: false, message: 'Valid category is required.' });

    const buy = roundETB(Math.max(0, Number(buyingPrice) || 0));
    const sell = roundETB(Math.max(0, Number(sellingPrice) || 0));
    const qty = Math.max(0, Math.floor(Number(quantity) || 0));
    const minQty = Math.max(0, Math.floor(Number(minQuantity) || 0));
    const commRate = Math.max(0, Math.min(100, Number(commissionRate) || 0));

    let imageFileId = null;
    if (req.file) {
      const saved = await saveBufferToGridFS({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        metadata: { businessId: String(req.businessId), kind: 'product_image' },
      });
      imageFileId = saved.fileId;
    }

    const code = productCode && String(productCode).trim() ? String(productCode).trim() : await generateProductCode(req.businessId);
    const product = await Product.create({
      businessId: req.businessId,
      productCode: code,
      name: String(name).trim(),
      categoryId: cat._id,
      imageFileId,
      buyingPrice: buy,
      weightedAvgCost: buy,
      sellingPrice: sell,
      quantity: qty,
      minQuantity: minQty,
      commissionRate: commRate,
      useProductCommissionRate: String(useProductCommissionRate) === 'true' || useProductCommissionRate === true,
      barcode: String(barcode).trim(),
      description: String(description).trim(),
      status: 'active',
      createdBy: req.user._id,
    });

    const businessDate = getBusinessDateForTimestamp(new Date(), req.business.businessDayStart);

    // Preserve initial cost/price history + FIFO lot if opening stock > 0
    await ProductPrice.create({
      businessId: req.businessId,
      productId: product._id,
      type: qty > 0 ? 'purchase_lot' : 'initial',
      buyingPrice: buy,
      landedUnitCost: buy,
      sellingPrice: sell,
      commissionRate: commRate,
      originalLotQty: qty,
      remainingLotQty: qty,
      note: 'Initial product setup',
      recordedBy: req.user._id,
    });

    if (qty > 0) {
      await InventoryMovement.create({
        businessId: req.businessId,
        productId: product._id,
        productName: product.name,
        type: 'opening',
        quantityDelta: qty,
        quantityBefore: 0,
        quantityAfter: qty,
        unitCost: buy,
        totalCostValue: roundETB(qty * buy),
        referenceModel: 'Product',
        referenceId: product._id,
        reason: 'Opening stock',
        businessDate,
        recordedBy: req.user._id,
      });
    }

    await checkProductStockAlert(product);

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'PRODUCT_CREATED',
      entity: 'Product',
      entityId: product._id,
      details: { name: product.name, productCode: product.productCode, buy, sell, qty },
    });

    res.status(201).json({ success: true, product: sanitizeProductForUser(product, req) });
  } catch (err) {
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const product = await Product.findOne({ _id: req.params.id, businessId: req.businessId });
    if (!product) return res.status(404).json({ success: false, message: 'Product not found.' });

    const {
      name,
      categoryId,
      buyingPrice,
      sellingPrice,
      minQuantity,
      commissionRate,
      useProductCommissionRate,
      barcode,
      description,
      status,
    } = req.body;

    const historyEntries = [];
    if (name) product.name = String(name).trim();
    if (categoryId) {
      const cat = await Category.findOne({ _id: categoryId, businessId: req.businessId });
      if (!cat) return res.status(400).json({ success: false, message: 'Category not found.' });
      product.categoryId = cat._id;
    }

    if (typeof buyingPrice !== 'undefined') {
      const newBuy = roundETB(Math.max(0, Number(buyingPrice) || 0));
      if (newBuy !== product.buyingPrice) {
        historyEntries.push({
          businessId: req.businessId,
          productId: product._id,
          type: 'buying_price_change',
          buyingPrice: newBuy,
          landedUnitCost: newBuy,
          sellingPrice: product.sellingPrice,
          commissionRate: product.commissionRate,
          note: `Buying price changed from ${product.buyingPrice} to ${newBuy} ETB`,
          recordedBy: req.user._id,
        });
        product.buyingPrice = newBuy;
      }
    }

    if (typeof sellingPrice !== 'undefined') {
      const newSell = roundETB(Math.max(0, Number(sellingPrice) || 0));
      if (newSell !== product.sellingPrice) {
        historyEntries.push({
          businessId: req.businessId,
          productId: product._id,
          type: 'selling_price_change',
          buyingPrice: product.buyingPrice,
          sellingPrice: newSell,
          commissionRate: product.commissionRate,
          note: `Base selling price changed from ${product.sellingPrice} to ${newSell} ETB`,
          recordedBy: req.user._id,
        });
        product.sellingPrice = newSell;
      }
    }

    if (typeof commissionRate !== 'undefined') {
      const newRate = Math.max(0, Math.min(100, Number(commissionRate) || 0));
      if (newRate !== product.commissionRate) {
        historyEntries.push({
          businessId: req.businessId,
          productId: product._id,
          type: 'commission_change',
          buyingPrice: product.buyingPrice,
          sellingPrice: product.sellingPrice,
          commissionRate: newRate,
          note: `Product commission rate changed from ${product.commissionRate}% to ${newRate}%`,
          recordedBy: req.user._id,
        });
        product.commissionRate = newRate;
      }
    }

    if (typeof useProductCommissionRate !== 'undefined') {
      product.useProductCommissionRate = String(useProductCommissionRate) === 'true' || useProductCommissionRate === true;
    }
    if (typeof minQuantity !== 'undefined') product.minQuantity = Math.max(0, Math.floor(Number(minQuantity) || 0));
    if (typeof barcode === 'string') product.barcode = barcode.trim();
    if (typeof description === 'string') product.description = description.trim();
    if (status && ['active', 'inactive'].includes(status)) product.status = status;

    if (req.file) {
      const saved = await saveBufferToGridFS({
        buffer: req.file.buffer,
        filename: req.file.originalname,
        contentType: req.file.mimetype,
        metadata: { businessId: String(req.businessId), kind: 'product_image' },
      });
      product.imageFileId = saved.fileId;
    }

    product.updatedBy = req.user._id;
    await product.save();
    if (historyEntries.length > 0) await ProductPrice.insertMany(historyEntries);
    await checkProductStockAlert(product);

    await logAudit({
      businessId: req.businessId,
      req,
      action: 'PRODUCT_UPDATED',
      entity: 'Product',
      entityId: product._id,
      details: { name: product.name, sellingPrice: product.sellingPrice, status: product.status },
    });

    res.json({ success: true, product: sanitizeProductForUser(product, req) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  sanitizeProductForUser,
};
