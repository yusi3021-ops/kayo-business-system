/**
 * Demo Data Seeder for Kayo Business System (MongoDB Atlas)
 * Security: NEVER hardcodes production credentials. Pass ADMIN_EMAIL & ADMIN_PASSWORD via env vars,
 * or run after completing the web Setup screen.
 *
 * Example:
 *   SEED_ADMIN_EMAIL=owner@kayo.local SEED_ADMIN_PASSWORD=YourStrongPass123! SEED_STAFF_PASSWORD=StaffPass123! npm run seed
 */
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');
const {
  Business,
  User,
  Role,
  Permission,
  UserPermission,
  Category,
  Product,
  ProductPrice,
  Supplier,
  StockPurchase,
  InventoryMovement,
  ExpenseCategory,
  Expense,
} = require('../models');
const { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } = require('../utilities/permissionsCatalog');
const { getBusinessDateForTimestamp } = require('../utilities/businessDay');

async function seed() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const staffPassword = process.env.SEED_STAFF_PASSWORD;

  if (!adminEmail || !adminPassword || !staffPassword) {
    console.error(
      'Missing seed credentials. Please provide environment variables:\n' +
      '  SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_STAFF_PASSWORD\n' +
      '(No default passwords are hardcoded in this repository.)'
    );
    process.exit(1);
  }

  await connectDB();
  let biz = await Business.findOne();
  let admin;

  if (!biz) {
    biz = await Business.create({
      systemName: 'Kayo Business System',
      currency: 'ETB',
      defaultLanguage: 'am',
      businessDayStart: '18:00',
      businessDayEnd: '18:00',
    });
    admin = await User.create({
      businessId: biz._id,
      role: 'ADMIN',
      fullName: 'Kayo Owner',
      email: adminEmail.toLowerCase(),
      passwordHash: await bcrypt.hash(adminPassword, 12),
      status: 'active',
    });
    biz.createdBy = admin._id;
    await biz.save();
    await Role.insertMany([
      { businessId: biz._id, code: 'ADMIN', name: 'Admin (Owner)', isOptional: false },
      { businessId: biz._id, code: 'CASHIER', name: 'Cashier', isOptional: false },
      { businessId: biz._id, code: 'STOCK_MANAGER', name: 'Stock Manager', isOptional: true },
    ]);
  } else {
    admin = await User.findOne({ businessId: biz._id, role: 'ADMIN' });
    console.log('[SEED] Existing business found; adding demo catalog/staff where missing.');
  }

  for (const p of PERMISSIONS) {
    await Permission.updateOne({ key: p.key }, { $set: p }, { upsert: true });
  }

  // Demo Cashier & optional Stock Manager
  let cashier = await User.findOne({ businessId: biz._id, username: 'cashier1' });
  if (!cashier) {
    cashier = await User.create({
      businessId: biz._id,
      role: 'CASHIER',
      fullName: 'Abebe Kebede',
      username: 'cashier1',
      phone: '+251911000101',
      commissionRate: 2,
      passwordHash: await bcrypt.hash(staffPassword, 12),
      status: 'active',
      createdBy: admin._id,
    });
    await UserPermission.insertMany(
      DEFAULT_ROLE_PERMISSIONS.CASHIER.map((k) => ({ businessId: biz._id, userId: cashier._id, permissionKey: k, granted: true, updatedBy: admin._id }))
    );
  }

  let stockMgr = await User.findOne({ businessId: biz._id, username: 'stock1' });
  if (!stockMgr) {
    stockMgr = await User.create({
      businessId: biz._id,
      role: 'STOCK_MANAGER',
      fullName: 'Sara Tadesse',
      username: 'stock1',
      phone: '+251911000202',
      passwordHash: await bcrypt.hash(staffPassword, 12),
      status: 'active',
      createdBy: admin._id,
    });
    await UserPermission.insertMany(
      DEFAULT_ROLE_PERMISSIONS.STOCK_MANAGER.map((k) => ({ businessId: biz._id, userId: stockMgr._id, permissionKey: k, granted: true, updatedBy: admin._id }))
    );
  }

  // Expense categories
  const defaultExpCats = ['Transportation', 'Electricity', 'Rent', 'Internet', 'Maintenance', 'Employee expenses', 'Packaging', 'Other'];
  for (const name of defaultExpCats) {
    await ExpenseCategory.updateOne(
      { businessId: biz._id, name },
      { $setOnInsert: { businessId: biz._id, name, isDefault: true, createdBy: admin._id } },
      { upsert: true }
    );
  }

  // Product Categories
  const phonesCat = await Category.findOneAndUpdate(
    { businessId: biz._id, name: 'Smartphones', parentId: null },
    { $setOnInsert: { businessId: biz._id, name: 'Smartphones', description: 'Mobile phones & devices', createdBy: admin._id } },
    { upsert: true, new: true }
  );
  const accCat = await Category.findOneAndUpdate(
    { businessId: biz._id, name: 'Accessories', parentId: null },
    { $setOnInsert: { businessId: biz._id, name: 'Accessories', description: 'Chargers, cases, earbuds', createdBy: admin._id } },
    { upsert: true, new: true }
  );

  // Suppliers
  const supplier = await Supplier.findOneAndUpdate(
    { businessId: biz._id, name: 'Addis Electronics Import' },
    { $setOnInsert: { businessId: biz._id, name: 'Addis Electronics Import', contactPerson: 'Dawit', phone: '+251911223344', address: 'Bole, Addis Ababa', createdBy: admin._id } },
    { upsert: true, new: true }
  );

  // Sample Products (includes the spec example: Samsung A15, buying 2,500 ETB, base selling 3,000 ETB!)
  const bDate = getBusinessDateForTimestamp(new Date(), biz.businessDayStart);
  const demoProducts = [
    { code: 'PRD-0001', name: 'Samsung A15', cat: phonesCat._id, buy: 2500, sell: 3000, qty: 20, min: 5, rate: 2 },
    { code: 'PRD-0002', name: 'iPhone 13 128GB', cat: phonesCat._id, buy: 42000, sell: 48000, qty: 6, min: 3, rate: 2 },
    { code: 'PRD-0003', name: 'USB-C Fast Charger 25W', cat: accCat._id, buy: 450, sell: 700, qty: 35, min: 10, rate: 5 },
    { code: 'PRD-0004', name: 'Wireless Earbuds Pro', cat: accCat._id, buy: 1200, sell: 1800, qty: 3, min: 5, rate: 4 },
  ];

  for (const dp of demoProducts) {
    const exists = await Product.findOne({ businessId: biz._id, productCode: dp.code });
    if (exists) continue;
    const prod = await Product.create({
      businessId: biz._id,
      productCode: dp.code,
      name: dp.name,
      categoryId: dp.cat,
      buyingPrice: dp.buy,
      weightedAvgCost: dp.buy,
      sellingPrice: dp.sell,
      quantity: dp.qty,
      minQuantity: dp.min,
      commissionRate: dp.rate,
      useProductCommissionRate: false,
      createdBy: admin._id,
    });
    const po = await StockPurchase.create({
      businessId: biz._id,
      purchaseNumber: `PO-DEMO-${dp.code}`,
      supplierId: supplier._id,
      supplierName: supplier.name,
      productId: prod._id,
      productName: prod.name,
      quantity: dp.qty,
      buyingPricePerUnit: dp.buy,
      merchandiseCost: dp.qty * dp.buy,
      additionalCost: 0,
      totalPurchaseCost: dp.qty * dp.buy,
      landedUnitCost: dp.buy,
      paymentStatus: dp.code === 'PRD-0002' ? 'partially_paid' : 'paid',
      paidAmount: dp.code === 'PRD-0002' ? 150000 : dp.qty * dp.buy,
      outstandingAmount: dp.code === 'PRD-0002' ? dp.qty * dp.buy - 150000 : 0,
      dueDate: dp.code === 'PRD-0002' ? new Date(Date.now() + 2 * 86400000) : null,
      purchaseDate: new Date(),
      businessDate: bDate,
      recordedBy: admin._id,
    });
    await ProductPrice.create({
      businessId: biz._id,
      productId: prod._id,
      type: 'purchase_lot',
      buyingPrice: dp.buy,
      landedUnitCost: dp.buy,
      sellingPrice: dp.sell,
      originalLotQty: dp.qty,
      remainingLotQty: dp.qty,
      stockPurchaseId: po._id,
      recordedBy: admin._id,
    });
    await InventoryMovement.create({
      businessId: biz._id,
      productId: prod._id,
      productName: prod.name,
      type: 'purchase',
      quantityDelta: dp.qty,
      quantityBefore: 0,
      quantityAfter: dp.qty,
      unitCost: dp.buy,
      totalCostValue: dp.qty * dp.buy,
      referenceModel: 'StockPurchase',
      referenceId: po._id,
      reason: 'Seed initial inventory',
      businessDate: bDate,
      recordedBy: admin._id,
    });
  }

  // Sample expense
  const rentCat = await ExpenseCategory.findOne({ businessId: biz._id, name: 'Electricity' });
  const expCount = await Expense.countDocuments({ businessId: biz._id });
  if (expCount === 0 && rentCat) {
    await Expense.create({
      businessId: biz._id,
      title: 'Shop Electricity Bill',
      categoryId: rentCat._id,
      categoryName: rentCat.name,
      amount: 1200,
      description: 'Monthly power bill',
      paymentMethod: 'cash',
      approvalStatus: 'approved',
      approvedBy: admin._id,
      approvedAt: new Date(),
      businessDate: bDate,
      recordedBy: admin._id,
      recordedByRole: 'ADMIN',
    });
  }

  console.log('[SEED] Demo data seeded cleanly. Cashiers: cashier1, Stock Manager: stock1');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('[SEED ERROR]', err);
  process.exit(1);
});
