import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShoppingCart, Package, Percent, Receipt, MessageSquare, TrendingUp, BarChart3 } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { formatETB } from '../../utils/format';
import StatCard from '../../components/StatCard';
import { LoadingSpinner } from '../../components/CommonUI';

export default function CashierDashboard() {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/dashboard/cashier')
      .then((res) => setData(res.data.dashboard))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Welcome, {user?.fullName}</h1>
          <p className="text-xs text-slate-500">Quick, simple, and mobile-friendly point of sale.</p>
        </div>
        {hasPermission('sales.create') && (
          <Link to="/cashier/new-sale" className="kayo-btn-primary py-3 px-6 text-base">
            <ShoppingCart className="w-5 h-5" /> {t('nav.newSale')}
          </Link>
        )}
      </div>

      {/* Permission-gated KPIs */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {typeof data?.dailyRevenue === 'number' && (
          <StatCard title="Today Revenue" value={formatETB(data.dailyRevenue)} icon={TrendingUp} accent="blue" />
        )}
        {typeof data?.dailyExpenditure === 'number' && (
          <StatCard title="My Today Expenses" value={formatETB(data.dailyExpenditure)} icon={Receipt} accent="rose" />
        )}
        {typeof data?.dailyNetProfit === 'number' && (
          <StatCard title="Today Net Profit" value={formatETB(data.dailyNetProfit)} icon={BarChart3} accent="emerald" />
        )}
        {data?.commission && (
          <StatCard
            title="Unpaid Commission"
            value={formatETB(data.commission.unpaid)}
            subtitle={`Today: ${formatETB(data.commission.today, false)}`}
            icon={Percent}
            accent="amber"
          />
        )}
      </div>

      {/* Quick Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <Link to="/cashier/new-sale" className="kayo-card-hover p-5 flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-kayo-blue text-white flex items-center justify-center"><ShoppingCart className="w-6 h-6" /></div>
          <span className="font-bold text-sm">{t('nav.newSale')}</span>
        </Link>
        <Link to="/cashier/products" className="kayo-card-hover p-5 flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950 text-kayo-blue flex items-center justify-center"><Package className="w-6 h-6" /></div>
          <span className="font-bold text-sm">{t('nav.products')}</span>
        </Link>
        <Link to="/cashier/expenses" className="kayo-card-hover p-5 flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950 text-rose-600 flex items-center justify-center"><Receipt className="w-6 h-6" /></div>
          <span className="font-bold text-sm">{t('nav.expenses')}</span>
        </Link>
        <Link to="/cashier/requests" className="kayo-card-hover p-5 flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 flex items-center justify-center"><MessageSquare className="w-6 h-6" /></div>
          <span className="font-bold text-sm">{t('nav.requests')}</span>
        </Link>
      </div>
    </div>
  );
}
