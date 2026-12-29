import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts';
import {
  TrendingUp, Wallet, ShoppingBag, Percent, Package, AlertTriangle,
  Users, ArrowUpRight, Boxes, Bell, CreditCard, RefreshCw,
} from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB, formatNumber } from '../../utils/format';
import { getTodayYMDAddis } from '../../utils/calendar';
import StatCard from '../../components/StatCard';
import PeriodSwitcher from '../../components/PeriodSwitcher';
import { LoadingSpinner, StatusBadge } from '../../components/CommonUI';

const COLORS = ['#0F4C81', '#1D4ED8', '#3B82F6', '#0EA5E9', '#64748B', '#111827'];

export default function AdminDashboard() {
  const { t } = useTranslation();
  const { toast } = useSystem();
  const { formatDate } = useLanguage();
  const [periodState, setPeriodState] = useState({
    period: 'daily',
    date: getTodayYMDAddis(),
    startDate: getTodayYMDAddis(),
    endDate: getTodayYMDAddis(),
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const { data: res } = await api.get('/dashboard/admin', { params: periodState });
      setData(res);
    } catch (err) {
      toast(getApiError(err, 'Failed to load dashboard.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [periodState, toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) return <LoadingSpinner label={t('common.loading')} />;
  const f = data?.financial || {};
  const b = data?.business || {};
  const c = data?.cashiers || {};
  const st = data?.stock || {};
  const notifs = data?.notifications || {};
  const paymentData = [
    { name: t('pos.cash'), value: f.paymentBreakdown?.cash || 0 },
    { name: t('pos.bank'), value: f.paymentBreakdown?.bank_transfer || 0 },
    { name: t('pos.mobile'), value: f.paymentBreakdown?.mobile_payment || 0 },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-6">
      {/* Header & Period Switcher */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t('nav.dashboard')}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {data?.bounds && `${formatDate(data.bounds.startBusinessDate)} → ${formatDate(data.bounds.endBusinessDate)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PeriodSwitcher value={periodState} onChange={setPeriodState} />
          <button onClick={loadDashboard} className="kayo-btn-secondary !py-2">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Financial Overview */}
      <section>
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Financial Overview (ETB)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard index={0} title={t('kpi.totalRevenue')} value={formatETB(f.totalRevenue)} icon={TrendingUp} accent="blue" />
          <StatCard index={1} title={t('kpi.grossProfit')} value={formatETB(f.grossProfit)} subtitle={`${t('kpi.cogs')}: ${formatETB(f.cogs, false)}`} icon={Wallet} accent="emerald" />
          <StatCard index={2} title={t('kpi.netProfit')} value={formatETB(f.netProfit)} icon={ArrowUpRight} accent={f.netProfit >= 0 ? 'emerald' : 'rose'} />
          <StatCard index={3} title={t('kpi.totalExpenditure')} value={formatETB(f.totalExpenditure)} icon={ShoppingBag} accent="rose" />
          <StatCard index={4} title={t('kpi.totalCommissions')} value={formatETB(f.totalCommissions)} subtitle={`Paid: ${formatETB(f.paidCommissions, false)}`} icon={Percent} accent="blue" />
          <StatCard index={5} title={t('kpi.unpaidCommissions')} value={formatETB(f.totalUnpaidCommissionsAll)} subtitle="Accrued monthly liability" icon={Percent} accent="amber" />
          <StatCard index={6} title={t('kpi.stockPurchases')} value={formatETB(f.totalStockPurchaseExpenditure)} subtitle="Capitalized into inventory" icon={Boxes} accent="slate" />
          <StatCard index={7} title={t('kpi.supplierPayables')} value={formatETB(f.totalSupplierPayables)} subtitle="Outstanding AP balance" icon={CreditCard} accent="rose" />
        </div>
      </section>

      {/* Business & Stock Snapshot */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard title={t('kpi.totalProducts')} value={formatNumber(b.totalProducts)} icon={Package} accent="blue" />
        <StatCard title={t('kpi.stockQuantity')} value={formatNumber(b.totalStockQuantity)} subtitle={`${t('kpi.inventoryValue')}: ${formatETB(st.inventoryValue, false)}`} icon={Boxes} accent="slate" />
        <StatCard title={t('kpi.productsSold')} value={formatNumber(b.totalProductsSold)} subtitle={`${b.salesTransactionCount || 0} txns`} icon={ShoppingBag} accent="emerald" />
        <StatCard title={t('kpi.lowStock')} value={formatNumber(b.lowStockProducts?.length || 0)} icon={AlertTriangle} accent="amber" />
        <StatCard title={t('kpi.outOfStock')} value={formatNumber(b.outOfStockProducts?.length || 0)} icon={AlertTriangle} accent="rose" />
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-3 gap-5">
        <div className="kayo-card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm">Revenue vs Expenses vs Net Profit</h3>
            <Link to="/admin/reports" className="text-xs font-semibold text-kayo-blue hover:underline">Full Reports →</Link>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.charts?.trend || []}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0F4C81" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0F4C81" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="npGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatETB(val)} />
                <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#0F4C81" strokeWidth={2.5} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="netProfit" name="Net Profit" stroke="#10B981" strokeWidth={2} fill="url(#npGrad)" />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#EF4444" strokeWidth={1.8} fill="none" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="kayo-card p-5">
          <h3 className="font-bold text-sm mb-4">Payment Method Breakdown</h3>
          {paymentData.length > 0 ? (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={paymentData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={4}>
                    {paymentData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => formatETB(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-16">No payments in selected period</p>
          )}
          <div className="space-y-1.5 mt-2 text-xs">
            {paymentData.map((p, i) => (
              <div key={p.name} className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                  {p.name}
                </span>
                <span className="font-bold">{formatETB(p.value, false)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Cashier Overview & Best Sellers */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="kayo-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-kayo-blue" />
              Cashier Performance ({c.count || 0})
            </h3>
            <Link to="/admin/cashiers" className="text-xs font-semibold text-kayo-blue hover:underline">Manage →</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="text-start py-2">Cashier</th>
                  <th className="text-end py-2">Sales</th>
                  <th className="text-end py-2">Revenue</th>
                  <th className="text-end py-2">Commission</th>
                  <th className="text-end py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {(c.performance || []).map((row) => (
                  <tr key={row.cashierId} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2.5 font-semibold">{row.fullName}</td>
                    <td className="py-2.5 text-end">{row.salesCount}</td>
                    <td className="py-2.5 text-end font-semibold">{formatETB(row.revenue, false)}</td>
                    <td className="py-2.5 text-end text-kayo-blue dark:text-blue-400">{formatETB(row.commissionEarned, false)}</td>
                    <td className="py-2.5 text-end"><StatusBadge status={row.status} /></td>
                  </tr>
                ))}
                {(c.performance || []).length === 0 && (
                  <tr><td colSpan={5} className="py-6 text-center text-slate-400">No cashiers created yet</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="kayo-card p-5">
          <h3 className="font-bold text-sm mb-4">Best-Selling Products</h3>
          {(b.bestSellingProducts || []).length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={b.bestSellingProducts} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="productName" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="quantitySold" name="Qty Sold" fill="#0F4C81" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-16">No sales yet in this period</p>
          )}
        </div>
      </div>

      {/* Alerts & Restock */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="kayo-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-500" />
              Unread Notifications ({notifs.unread?.length || 0})
            </h3>
            <Link to="/admin/notifications" className="text-xs font-semibold text-kayo-blue hover:underline">View All →</Link>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(notifs.unread || []).map((n) => (
              <div key={n._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs">
                <p className="font-bold text-slate-800 dark:text-slate-100">{n.title}</p>
                <p className="text-slate-500 mt-0.5">{n.message}</p>
              </div>
            ))}
            {(notifs.unread || []).length === 0 && (
              <p className="text-xs text-slate-400 py-6 text-center">All caught up! No unread alerts.</p>
            )}
          </div>
        </div>

        <div className="kayo-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              Products Needing Restock ({st.productsNeedingRestock?.length || 0})
            </h3>
            <Link to="/admin/inventory" className="text-xs font-semibold text-kayo-blue hover:underline">Add Stock →</Link>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(st.productsNeedingRestock || []).map((p) => (
              <div key={p._id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                <div>
                  <p className="font-bold">{p.name}</p>
                  <p className="text-slate-500">{p.productCode} · Min: {p.minQuantity}</p>
                </div>
                <span className={`kayo-badge ${p.quantity <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                  {p.quantity} left
                </span>
              </div>
            ))}
            {(st.productsNeedingRestock || []).length === 0 && (
              <p className="text-xs text-slate-400 py-6 text-center">Inventory levels are healthy.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
