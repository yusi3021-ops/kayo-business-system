import React, { useState, useEffect } from 'react';
import { Package, Boxes, AlertTriangle } from 'lucide-react';
import api from '../../api/client';
import { formatNumber } from '../../utils/format';
import { useLanguage } from '../../context/LanguageContext';
import StatCard from '../../components/StatCard';
import { LoadingSpinner } from '../../components/CommonUI';

export default function StockDashboard() {
  const { formatDateTime } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/dashboard/stock')
      .then((res) => setData(res.data.dashboard))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold">Stock Manager Dashboard</h1>
        <p className="text-xs text-slate-500">Inventory control only (financial revenue, profit & commissions remain private to Admin).</p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Total Products" value={formatNumber(data?.totalProducts)} icon={Package} accent="blue" />
        <StatCard title="Total Stock Qty" value={formatNumber(data?.totalStockQuantity)} icon={Boxes} accent="emerald" />
        <StatCard title="Low Stock Alerts" value={formatNumber(data?.lowStockCount)} icon={AlertTriangle} accent="amber" />
        <StatCard title="Out of Stock" value={formatNumber(data?.outOfStockCount)} icon={AlertTriangle} accent="rose" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="kayo-card p-5 space-y-2">
          <h2 className="font-bold text-sm">Low & Out-of-Stock Products</h2>
          {[...(data?.outOfStockProducts || []), ...(data?.lowStockProducts || [])].map((p) => (
            <div key={p._id} className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              <div><p className="font-bold">{p.name}</p><p className="text-slate-400 font-mono">{p.productCode}</p></div>
              <span className={`kayo-badge ${p.quantity <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{p.quantity} / min {p.minQuantity}</span>
            </div>
          ))}
        </div>

        <div className="kayo-card p-5 space-y-2">
          <h2 className="font-bold text-sm">Recent Stock Movements</h2>
          {(data?.recentMovements || []).map((m) => (
            <div key={m._id} className="flex justify-between items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              <div>
                <p className="font-bold">{m.productName}</p>
                <p className="text-slate-400">{m.type.replace('_', ' ')} · {formatDateTime(m.createdAt)}</p>
              </div>
              <span className={`font-extrabold ${m.quantityDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
