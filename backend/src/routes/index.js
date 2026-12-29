const express = require('express');
const router = express.Router();

const { authenticate } = require('../middleware/auth');
const { requireRole, requirePermission, requireAnyPermission } = require('../middleware/permissions');
const { upload } = require('../middleware/upload');

const setupCtrl = require('../controllers/setupController');
const authCtrl = require('../controllers/authController');
const userCtrl = require('../controllers/userController');
const categoryCtrl = require('../controllers/categoryController');
const productCtrl = require('../controllers/productController');
const supplierCtrl = require('../controllers/supplierController');
const inventoryCtrl = require('../controllers/inventoryController');
const saleCtrl = require('../controllers/saleController');
const commissionCtrl = require('../controllers/commissionController');
const expenseCtrl = require('../controllers/expenseController');
const cashCtrl = require('../controllers/cashRegisterController');
const dashboardCtrl = require('../controllers/dashboardController');
const reportCtrl = require('../controllers/reportController');
const closingCtrl = require('../controllers/closingController');
const commCtrl = require('../controllers/communicationController');
const settingsCtrl = require('../controllers/settingsController');
const fileCtrl = require('../controllers/fileController');
const auditCtrl = require('../controllers/auditController');

// Health check
router.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'kayo-business-system', timestamp: new Date().toISOString() });
});

// One-time secure setup
router.get('/setup/status', setupCtrl.getSetupStatus);
router.post('/setup/initialize', setupCtrl.initializeSystem);

// Auth (public)
router.post('/auth/login', authCtrl.login);
router.post('/auth/2fa/verify', authCtrl.verifyTwoFactorLogin);
router.post('/auth/google', authCtrl.googleLogin);
router.post('/auth/refresh', authCtrl.refreshToken);
router.post('/auth/logout', authCtrl.logout);
router.post('/auth/password-reset/request', authCtrl.requestPasswordReset);
router.post('/auth/password-reset/confirm', authCtrl.confirmPasswordReset);

// GridFS file streaming (product images / receipts)
router.get('/files/:fileId', fileCtrl.streamFile);

// Protected routes below
router.use(authenticate);

// Current user
router.get('/auth/me', authCtrl.getMe);
router.post('/auth/change-password', authCtrl.changeOwnPassword);
router.put('/auth/preferences', authCtrl.updateOwnPreferences);

// Dashboards (strictly separated by role!)
router.get('/dashboard/admin', requireRole('ADMIN'), dashboardCtrl.getAdminDashboard);
router.get('/dashboard/cashier', requireRole('CASHIER', 'ADMIN'), dashboardCtrl.getCashierDashboard);
router.get('/dashboard/stock', requireRole('STOCK_MANAGER', 'ADMIN'), dashboardCtrl.getStockManagerDashboard);

// Staff & permissions (ADMIN only)
router.get('/users', requireRole('ADMIN'), userCtrl.listUsers);
router.post('/users', requireRole('ADMIN'), userCtrl.createStaffUser);
router.put('/users/:id', requireRole('ADMIN'), userCtrl.updateStaffUser);
router.put('/users/:id/permissions', requireRole('ADMIN'), userCtrl.updateUserPermissions);
router.post('/users/:id/reset-password', requireRole('ADMIN'), userCtrl.resetStaffPassword);

// Categories
router.get('/categories', categoryCtrl.listCategories);
router.post('/categories', requireRole('ADMIN'), categoryCtrl.createCategory);
router.put('/categories/:id', requireRole('ADMIN'), categoryCtrl.updateCategory);

// Products
router.get('/products', requireAnyPermission('products.view', 'inventory.view', 'sales.create'), productCtrl.listProducts);
router.get('/products/:id', requireAnyPermission('products.view', 'inventory.view', 'sales.create'), productCtrl.getProduct);
router.post('/products', requireRole('ADMIN'), upload.single('image'), productCtrl.createProduct);
router.put('/products/:id', requireRole('ADMIN'), upload.single('image'), productCtrl.updateProduct);

// Suppliers & Payables
router.get('/suppliers', requireAnyPermission('suppliers.view', 'inventory.add_stock'), supplierCtrl.listSuppliers);
router.post('/suppliers', requireRole('ADMIN'), supplierCtrl.createSupplier);
router.put('/suppliers/:id', requireRole('ADMIN'), supplierCtrl.updateSupplier);
router.get('/suppliers/payables', requireRole('ADMIN'), supplierCtrl.getPayablesOverview);

// Inventory & Stock Purchases
router.get('/inventory/purchases', requirePermission('inventory.purchase_history.view'), inventoryCtrl.listStockPurchases);
router.post('/inventory/purchases', requirePermission('inventory.add_stock'), upload.single('invoice'), inventoryCtrl.createStockPurchase);
router.post('/inventory/purchases/:id/payments', requireRole('ADMIN'), inventoryCtrl.recordSupplierPayment);
router.put('/inventory/purchases/:id/due-date', requireRole('ADMIN'), inventoryCtrl.updatePayableDueDate);
router.post('/inventory/adjustments', requirePermission('inventory.adjust'), inventoryCtrl.createStockAdjustment);
router.get('/inventory/movements', requireAnyPermission('inventory.view', 'inventory.adjust'), inventoryCtrl.listInventoryMovements);

// Sales (16-step atomic POS + offline idempotent sync + refunds/cancellations)
router.post('/sales', requirePermission('sales.create'), saleCtrl.createSale);
router.post('/sales/sync-offline', requirePermission('sales.create'), saleCtrl.syncOfflineSales);
router.get('/sales', requirePermission('sales.history.view'), saleCtrl.listSales);
router.get('/sales/:id', requirePermission('sales.detail.view'), saleCtrl.getSaleDetail);
router.post('/sales/:id/refund', requireRole('ADMIN'), saleCtrl.refundSale);
router.post('/sales/:id/cancel', requireRole('ADMIN'), saleCtrl.cancelSale);

// Commissions (Monthly-only payout enforcement)
router.get('/commissions', requireAnyPermission('commission.amount.view', 'commission.rate.view'), commissionCtrl.listCommissions);
router.post('/commissions/pay-monthly', requireRole('ADMIN'), commissionCtrl.payMonthlyCommission);
router.get('/commissions/payments', requireAnyPermission('commission.amount.view'), commissionCtrl.listCommissionPayments);

// Expenses
router.get('/expense-categories', expenseCtrl.listExpenseCategories);
router.post('/expense-categories', requireRole('ADMIN'), expenseCtrl.createExpenseCategory);
router.put('/expense-categories/:id', requireRole('ADMIN'), expenseCtrl.updateExpenseCategory);
router.get('/expenses', requireAnyPermission('expenses.view_own', 'expenses.create'), expenseCtrl.listExpenses);
router.post('/expenses', requirePermission('expenses.create'), upload.single('receipt'), expenseCtrl.createExpense);
router.put('/expenses/:id/review', requireRole('ADMIN'), expenseCtrl.reviewExpense);

// Cash Register
router.get('/cash-register/sessions', cashCtrl.listCashSessions);
router.post('/cash-register/open', cashCtrl.openCashSession);
router.post('/cash-register/:id/movement', cashCtrl.addCashMovement);
router.post('/cash-register/:id/close', cashCtrl.closeCashSession);
router.put('/cash-register/:id/approve', requireRole('ADMIN'), cashCtrl.approveCashSession);

// Reports & Export (ADMIN only)
router.get('/reports/financial', requireRole('ADMIN'), reportCtrl.getFinancialReport);
router.get('/reports/products', requireRole('ADMIN'), reportCtrl.getProductPerformanceReport);
router.get('/reports/export', requireRole('ADMIN'), reportCtrl.exportReport);

// Business History & Daily Closings (ADMIN only)
router.get('/closings', requireRole('ADMIN'), closingCtrl.listDailyClosings);
router.post('/closings/run', requireRole('ADMIN'), closingCtrl.triggerManualClosing);

// Requests, Messages & Notifications
router.get('/requests', commCtrl.listRequests);
router.post('/requests', requirePermission('requests.use'), commCtrl.createRequest);
router.post('/requests/:id/messages', commCtrl.replyToRequest);
router.put('/requests/:id/status', requireRole('ADMIN'), commCtrl.updateRequestStatus);
router.get('/notifications', commCtrl.listNotifications);
router.put('/notifications/:id/read', commCtrl.markNotificationRead);

// Admin Settings, Google OAuth, 2FA, Backups
router.get('/settings', requireRole('ADMIN'), settingsCtrl.getSettings);
router.put('/settings/business', requireRole('ADMIN'), settingsCtrl.updateBusinessSettings);
router.post('/settings/google/link', requireRole('ADMIN'), settingsCtrl.linkOrChangeGoogleAccount);
router.post('/settings/google/unlink', requireRole('ADMIN'), settingsCtrl.unlinkGoogleAccount);
router.put('/settings/email', requireRole('ADMIN'), settingsCtrl.changeAdminEmail);
router.post('/settings/2fa/setup', requireRole('ADMIN'), settingsCtrl.setupTwoFactor);
router.post('/settings/2fa/enable', requireRole('ADMIN'), settingsCtrl.enableTwoFactor);
router.post('/settings/2fa/disable', requireRole('ADMIN'), settingsCtrl.disableTwoFactor);
router.get('/settings/backup/export', requireRole('ADMIN'), settingsCtrl.exportBusinessBackup);

// Audit Logs (ADMIN only)
router.get('/audit-logs', requireRole('ADMIN'), auditCtrl.listAuditLogs);

module.exports = router;
