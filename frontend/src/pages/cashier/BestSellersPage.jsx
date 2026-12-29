import React, { useState, useEffect } from 'react';
import { TrendingUp } from 'lucide-react';
import api from '../../api/client';
import { LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function BestSellersPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/dashboard/cashier')
      .then((res) => setItems(res.data.dashboard?.bestSellingProducts || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">Best-Selling Products</h1>
      {items.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={TrendingUp} title="No sales data yet" /></div>
      ) : (
        <div className="kayo-card divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((it, idx) => (
            <div key={it._id} className="px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-kayo-blue text-white text-xs font-bold flex items-center justify-center">
                  {idx + 1}
                </span>
                <span className="font-semibold text-sm">{it.productName}</span>
              </div>
              <span className="kayo-badge bg-emerald-100 text-emerald-700">{it.totalSold} sold</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
