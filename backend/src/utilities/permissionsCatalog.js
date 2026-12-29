/**
 * Canonical Permission Catalog for Kayo Business System
 * Every permission is enforced strictly on the BACKEND.
 */

const PERMISSIONS = [
  // Admin / System
  { key: 'admin.all', group: 'admin', description: 'Full administrative control' },

  // Cashier individual permissions (independently toggled by Admin per cashier)
  { key: 'sales.create', group: 'sales', description: 'Create and submit customer sales' },
  { key: 'sales.override_price', group: 'sales', description: 'Enter actual selling price above base price' },
  { key: 'sales.apply_discount', group: 'sales', description: 'Apply discounts on sales' },
  { key: 'sales.history.view', group: 'sales', description: 'View sales history' },
  { key: 'sales.detail.view', group: 'sales', description: 'View individual sale details' },
  { key: 'sales.stats.view', group: 'sales', description: 'View daily sales statistics' },
  { key: 'products.view', group: 'products', description: 'View product list and base prices' },
  { key: 'products.stock.view', group: 'products', description: 'View product stock quantities' },
  { key: 'products.bestsellers.view', group: 'products', description: 'View best-selling products' },
  { key: 'products.sold_count.view', group: 'products', description: 'View total products sold' },
  { key: 'commission.rate.view', group: 'commission', description: 'View own commission percentage' },
  { key: 'commission.amount.view', group: 'commission', description: 'View own commission money (per sale, total, paid, unpaid)' },
  { key: 'finance.daily_revenue.view', group: 'finance', description: 'View daily total revenue' },
  { key: 'finance.daily_expense.view', group: 'finance', description: 'View daily expenditure' },
  { key: 'finance.daily_profit.view', group: 'finance', description: 'View daily net profit' },
  { key: 'expenses.create', group: 'expenses', description: 'Record own expenditures' },
  { key: 'expenses.view_own', group: 'expenses', description: 'View own expenditures' },
  { key: 'requests.use', group: 'communication', description: 'Send and view requests/messages to Admin' },

  // Stock Manager permissions
  { key: 'inventory.view', group: 'inventory', description: 'View stock quantities and alerts' },
  { key: 'inventory.add_stock', group: 'inventory', description: 'Record stock purchases / add stock' },
  { key: 'inventory.purchase_history.view', group: 'inventory', description: 'View previous stock purchases' },
  { key: 'inventory.adjust', group: 'inventory', description: 'Record damaged, missing, and adjusted stock' },
  { key: 'suppliers.view', group: 'suppliers', description: 'View supplier information' },
];

const DEFAULT_ROLE_PERMISSIONS = {
  ADMIN: ['admin.all', ...PERMISSIONS.map((p) => p.key)],
  CASHIER: [
    'sales.create',
    'sales.override_price',
    'sales.apply_discount',
    'sales.history.view',
    'sales.detail.view',
    'products.view',
    'commission.rate.view',
    'commission.amount.view',
    'expenses.create',
    'expenses.view_own',
    'requests.use',
    // Financial summary, stock quantity, best-sellers, daily stats are OFF by default until Admin grants!
  ],
  STOCK_MANAGER: [
    'products.view',
    'products.stock.view',
    'inventory.view',
    'inventory.add_stock',
    'inventory.purchase_history.view',
    'inventory.adjust',
    'requests.use',
    // suppliers.view is optional until granted; financial/commission/cashier perms NEVER granted by default
  ],
};

// Permissions that a Stock Manager is normally restricted from receiving accidentally
const FINANCIAL_RESTRICTED_KEYS = new Set([
  'finance.daily_revenue.view',
  'finance.daily_profit.view',
  'commission.rate.view',
  'commission.amount.view',
  'admin.all',
]);

module.exports = {
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  FINANCIAL_RESTRICTED_KEYS,
};
