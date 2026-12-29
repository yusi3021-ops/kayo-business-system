import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import api from '../../api/client';
import { LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function LowStockPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/products', { params: { stockFilter: 'out' } }),
      api.get('/products', { params: { stockFilter: 'low' } }),
    ]).then(([oRes, lRes]) => {
      setItems([...(oRes.data.products || []), ...(lRes.data.products || [])]);
    }).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">Low-Stock & Out-of-Stock Alerts</h1>
      {items.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={AlertTriangle} title="All products are well stocked!" /></div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-start px-5 py-3">Product</th>
                <th className="text-start px-5 py-3">Code</th>
                <th className="text-end px-5 py-3">Available</th>
                <th className="text-end px-5 py-3">Min Threshold</th>
                <th className="text-center px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-5 py-3 font-semibold">{p.name}</td>
                  <td className="px-5 py-3 font-mono text-xs">{p.productCode}</td>
                  <td className="px-5 py-3 text-end font-bold">{p.quantity}</td>
                  <td className="px-5 py-3 text-end">{p.minQuantity}</td>
                  <td className="px-5 py-3 text-center">
                    <span className={`kayo-badge ${p.quantity <= 0 ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>
                      {p.quantity <= 0 ? 'Out of Stock' : 'Low Stock'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
