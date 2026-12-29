import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Tags, Package, Boxes, Truck, Users, UserCog, Percent,
  ShoppingCart, Receipt, BarChart3, History, Wallet, Bell, MessageSquare,
  Download, ShieldCheck, Settings, LogOut, Menu, X, Sun, Moon, Wifi, WifiOff,
  RefreshCw, TrendingUp, AlertTriangle, ClipboardList, User, Globe,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useTheme } from '../context/ThemeContext';
import { useSystem } from '../context/SystemContext';

export default function Layout({ children }) {
  const { t } = useTranslation();
  const { user, business, logout, hasPermission } = useAuth();
  const { lang, setLang } = useLanguage();
  const { dark, toggleTheme } = useTheme();
  const { systemName, online, pendingQueue, syncing, syncOfflineQueue, unreadCount } = useSystem();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  let navItems = [];
  if (user?.role === 'ADMIN') {
    navItems = [
      { to: '/admin', icon: LayoutDashboard, label: t('nav.dashboard'), end: true },
      { to: '/admin/categories', icon: Tags, label: t('nav.categories') },
      { to: '/admin/products', icon: Package, label: t('nav.products') },
      { to: '/admin/inventory', icon: Boxes, label: t('nav.inventory') },
      { to: '/admin/suppliers', icon: Truck, label: t('nav.suppliers') },
      { to: '/admin/cashiers', icon: Users, label: t('nav.cashiers') },
      { to: '/admin/stock-managers', icon: UserCog, label: t('nav.stockManagers') },
      { to: '/admin/commissions', icon: Percent, label: t('nav.commissions') },
      { to: '/admin/sales', icon: ShoppingCart, label: t('nav.sales') },
      { to: '/admin/expenses', icon: Receipt, label: t('nav.expenses') },
      { to: '/admin/reports', icon: BarChart3, label: t('nav.reports') },
      { to: '/admin/history', icon: History, label: t('nav.history') },
      { to: '/admin/cash-register', icon: Wallet, label: t('nav.cashRegister') },
      { to: '/admin/notifications', icon: Bell, label: t('nav.notifications'), badge: unreadCount },
      { to: '/admin/requests', icon: MessageSquare, label: t('nav.requests') },
      { to: '/admin/security', icon: ShieldCheck, label: t('nav.security') },
      { to: '/admin/settings', icon: Settings, label: t('nav.settings') },
    ];
  } else if (user?.role === 'CASHIER') {
    navItems = [
      { to: '/cashier', icon: LayoutDashboard, label: t('nav.dashboard'), end: true },
      hasPermission('sales.create') && { to: '/cashier/new-sale', icon: ShoppingCart, label: t('nav.newSale') },
      hasPermission('products.view') && { to: '/cashier/products', icon: Package, label: t('nav.products') },
      hasPermission('sales.history.view') && { to: '/cashier/sales', icon: History, label: t('nav.salesHistory') },
      hasPermission('expenses.create') && { to: '/cashier/expenses', icon: Receipt, label: t('nav.expenses') },
      (hasPermission('commission.amount.view') || hasPermission('commission.rate.view')) && {
        to: '/cashier/commission', icon: Percent, label: t('nav.myCommission'),
      },
      (hasPermission('finance.daily_revenue.view') || hasPermission('finance.daily_profit.view') || hasPermission('sales.stats.view')) && {
        to: '/cashier/daily-summary', icon: BarChart3, label: t('nav.dailySummary'),
      },
      hasPermission('products.bestsellers.view') && {
        to: '/cashier/best-sellers', icon: TrendingUp, label: t('nav.bestSellers'),
      },
      { to: '/cashier/requests', icon: MessageSquare, label: t('nav.requests') },
      { to: '/cashier/account', icon: User, label: t('nav.myAccount') },
    ].filter(Boolean);
  } else if (user?.role === 'STOCK_MANAGER') {
    navItems = [
      { to: '/stock', icon: LayoutDashboard, label: t('nav.dashboard'), end: true },
      { to: '/stock/products', icon: Package, label: t('nav.products') },
      hasPermission('inventory.add_stock') && { to: '/stock/inventory', icon: Boxes, label: t('nav.addStock') },
      { to: '/stock/low-stock', icon: AlertTriangle, label: t('nav.lowStock') },
      hasPermission('inventory.adjust') && { to: '/stock/adjustments', icon: ClipboardList, label: t('nav.adjustments') },
      hasPermission('suppliers.view') && { to: '/stock/suppliers', icon: Truck, label: t('nav.suppliers') },
      { to: '/stock/requests', icon: MessageSquare, label: t('nav.requests') },
      { to: '/stock/account', icon: User, label: t('nav.myAccount') },
    ].filter(Boolean);
  }

  const SidebarContent = (
    <div className="flex flex-col h-full bg-kayo-ink text-white">
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-kayo-blue flex items-center justify-center font-black text-lg shadow-lg shrink-0">
            K
          </div>
          <div className="min-w-0">
            <h1 className="font-extrabold text-sm leading-tight truncate">{systemName}</h1>
            <p className="text-[11px] text-blue-300 font-medium tracking-wide uppercase">
              {user?.role?.replace('_', ' ')}
            </p>
          </div>
        </div>
        <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-1 text-slate-400 hover:text-white">
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-kayo-blue text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1">{item.label}</span>
              {item.badge > 0 && (
                <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-rose-500 text-white">
                  {item.badge}
                </span>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10">
        <div className="px-3 py-2 mb-2 rounded-xl bg-white/5 text-xs">
          <p className="font-semibold truncate">{user?.fullName}</p>
          <p className="text-slate-400 truncate">{user?.email || `@${user?.username}`}</p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-300 hover:bg-rose-500/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-kayo-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSidebarOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative w-64 max-w-[82vw] h-full z-10 shadow-2xl"
            >
              {SidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-kayo-blue dark:text-blue-300 font-semibold">
                ETB
              </span>
              {business && (
                <span>
                  {business.businessDayStart} – {business.businessDayEnd} (Addis Ababa)
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Offline / Pending Sync Indicator */}
            {!online ? (
              <span className="kayo-badge bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                {t('app.offline')}
              </span>
            ) : pendingQueue.length > 0 ? (
              <button
                onClick={syncOfflineQueue}
                disabled={syncing}
                className="kayo-badge bg-blue-100 text-kayo-blue hover:bg-blue-200 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {pendingQueue.length} Pending — {t('app.syncNow')}
              </button>
            ) : (
              <span className="hidden md:inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium px-2">
                <Wifi className="w-3.5 h-3.5" />
                {t('app.online')}
              </span>
            )}

            {/* Language Switcher */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl px-2 py-1">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="am">አማርኛ</option>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </div>

            {/* Dark Mode Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
              aria-label="Toggle dark mode"
            >
              {dark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
