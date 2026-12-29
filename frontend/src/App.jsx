import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { SystemProvider } from './context/SystemContext';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import ToastContainer from './components/Toast';
import { LoadingSpinner } from './components/CommonUI';

// Auth pages
import LoginPage from './pages/auth/LoginPage';
import SetupPage from './pages/auth/SetupPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';

// Admin pages
import AdminDashboard from './pages/admin/AdminDashboard';
import CategoriesPage from './pages/admin/CategoriesPage';
import ProductsPage from './pages/admin/ProductsPage';
import InventoryPage from './pages/admin/InventoryPage';
import SuppliersPage from './pages/admin/SuppliersPage';
import StaffManagementPage from './pages/admin/StaffManagementPage';
import CommissionsPage from './pages/admin/CommissionsPage';
import SalesPage from './pages/admin/SalesPage';
import ExpensesPage from './pages/admin/ExpensesPage';
import ReportsPage from './pages/admin/ReportsPage';
import BusinessHistoryPage from './pages/admin/BusinessHistoryPage';
import CashRegisterPage from './pages/admin/CashRegisterPage';
import NotificationsPage from './pages/admin/NotificationsPage';
import RequestsMessagesPage from './pages/admin/RequestsMessagesPage';
import SecurityAuditPage from './pages/admin/SecurityAuditPage';
import SettingsPage from './pages/admin/SettingsPage';

// Cashier pages
import CashierDashboard from './pages/cashier/CashierDashboard';
import NewSalePage from './pages/cashier/NewSalePage';
import CashierCommissionPage from './pages/cashier/CashierCommissionPage';
import DailySummaryPage from './pages/cashier/DailySummaryPage';
import BestSellersPage from './pages/cashier/BestSellersPage';
import AccountPage from './pages/cashier/AccountPage';

// Stock manager pages
import StockDashboard from './pages/stock/StockDashboard';
import LowStockPage from './pages/stock/LowStockPage';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (user.role === 'STOCK_MANAGER') return <Navigate to="/stock" replace />;
  return <Navigate to="/cashier" replace />;
}

function wrap(node, roles, permission) {
  return (
    <ProtectedRoute roles={roles} permission={permission}>
      <Layout>{node}</Layout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <SystemProvider>
            <BrowserRouter>
              <Routes>
                <Route path="/" element={<HomeRedirect />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/setup" element={<SetupPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />

                {/* Admin Routes */}
                <Route path="/admin" element={wrap(<AdminDashboard />, ['ADMIN'])} />
                <Route path="/admin/categories" element={wrap(<CategoriesPage />, ['ADMIN'])} />
                <Route path="/admin/products" element={wrap(<ProductsPage />, ['ADMIN'])} />
                <Route path="/admin/inventory" element={wrap(<InventoryPage />, ['ADMIN'])} />
                <Route path="/admin/suppliers" element={wrap(<SuppliersPage />, ['ADMIN'])} />
                <Route path="/admin/cashiers" element={wrap(<StaffManagementPage role="CASHIER" />, ['ADMIN'])} />
                <Route path="/admin/stock-managers" element={wrap(<StaffManagementPage role="STOCK_MANAGER" />, ['ADMIN'])} />
                <Route path="/admin/commissions" element={wrap(<CommissionsPage />, ['ADMIN'])} />
                <Route path="/admin/sales" element={wrap(<SalesPage />, ['ADMIN'])} />
                <Route path="/admin/expenses" element={wrap(<ExpensesPage />, ['ADMIN'])} />
                <Route path="/admin/reports" element={wrap(<ReportsPage />, ['ADMIN'])} />
                <Route path="/admin/history" element={wrap(<BusinessHistoryPage />, ['ADMIN'])} />
                <Route path="/admin/cash-register" element={wrap(<CashRegisterPage />, ['ADMIN'])} />
                <Route path="/admin/notifications" element={wrap(<NotificationsPage />, ['ADMIN'])} />
                <Route path="/admin/requests" element={wrap(<RequestsMessagesPage />, ['ADMIN'])} />
                <Route path="/admin/security" element={wrap(<SecurityAuditPage />, ['ADMIN'])} />
                <Route path="/admin/settings" element={wrap(<SettingsPage />, ['ADMIN'])} />

                {/* Cashier Routes (strictly permission-gated) */}
                <Route path="/cashier" element={wrap(<CashierDashboard />, ['CASHIER', 'ADMIN'])} />
                <Route path="/cashier/new-sale" element={wrap(<NewSalePage />, ['CASHIER', 'ADMIN'], 'sales.create')} />
                <Route path="/cashier/products" element={wrap(<ProductsPage />, ['CASHIER', 'ADMIN'], 'products.view')} />
                <Route path="/cashier/sales" element={wrap(<SalesPage />, ['CASHIER', 'ADMIN'], 'sales.history.view')} />
                <Route path="/cashier/expenses" element={wrap(<ExpensesPage />, ['CASHIER', 'ADMIN'], 'expenses.create')} />
                <Route path="/cashier/commission" element={wrap(<CashierCommissionPage />, ['CASHIER', 'ADMIN'])} />
                <Route path="/cashier/daily-summary" element={wrap(<DailySummaryPage />, ['CASHIER', 'ADMIN'])} />
                <Route path="/cashier/best-sellers" element={wrap(<BestSellersPage />, ['CASHIER', 'ADMIN'], 'products.bestsellers.view')} />
                <Route path="/cashier/requests" element={wrap(<RequestsMessagesPage />, ['CASHIER', 'ADMIN'])} />
                <Route path="/cashier/account" element={wrap(<AccountPage />, ['CASHIER', 'ADMIN'])} />

                {/* Optional Stock Manager Routes */}
                <Route path="/stock" element={wrap(<StockDashboard />, ['STOCK_MANAGER', 'ADMIN'])} />
                <Route path="/stock/products" element={wrap(<ProductsPage />, ['STOCK_MANAGER', 'ADMIN'])} />
                <Route path="/stock/inventory" element={wrap(<InventoryPage />, ['STOCK_MANAGER', 'ADMIN'], 'inventory.add_stock')} />
                <Route path="/stock/low-stock" element={wrap(<LowStockPage />, ['STOCK_MANAGER', 'ADMIN'])} />
                <Route path="/stock/adjustments" element={wrap(<InventoryPage />, ['STOCK_MANAGER', 'ADMIN'], 'inventory.adjust')} />
                <Route path="/stock/suppliers" element={wrap(<SuppliersPage />, ['STOCK_MANAGER', 'ADMIN'], 'suppliers.view')} />
                <Route path="/stock/requests" element={wrap(<RequestsMessagesPage />, ['STOCK_MANAGER', 'ADMIN'])} />
                <Route path="/stock/account" element={wrap(<AccountPage />, ['STOCK_MANAGER', 'ADMIN'])} />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              <ToastContainer />
            </BrowserRouter>
          </SystemProvider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
