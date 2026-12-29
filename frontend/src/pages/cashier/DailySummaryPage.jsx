import React, { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, ShoppingBag, Receipt } from 'lucide-react';
import api from '../../api/client';
import { formatETB, formatNumber } from '../../utils/format';
import StatCard from '../../components/StatCard';
import { LoadingSpinner } from '../../components/CommonUI';

export default function DailySummaryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/dashboard/cashier')
      .then((res) => setData(res.data.dashboard))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">Daily Summary</h1>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {typeof data?.dailyRevenue === 'number' && <StatCard title="Daily Revenue" value={formatETB(data.dailyRevenue)} icon={TrendingUp} accent="blue" />}
        {typeof data?.dailyExpenditure === 'number' && <StatCard title="Daily Expenditure" value={formatETB(data.dailyExpenditure)} icon={Receipt} accent="rose" />}
        {typeof data?.dailyNetProfit === 'number' && <StatCard title="Daily Net Profit" value={formatETB(data.dailyNetProfit)} icon={BarChart3} accent="emerald" />}
        {typeof data?.dailyTransactionCount === 'number' && <StatCard title="Transactions" value={formatNumber(data.dailyTransactionCount)} icon={ShoppingBag} accent="slate" />}
        {typeof data?.totalProductsSold === 'number' && <StatCard title="Products Sold" value={formatNumber(data.totalProductsSold)} icon={ShoppingBag} accent="blue" />}
      </div>
    </div>
  );
}
