import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Search, Edit2, Package } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { formatETB, getImageUrl } from '../../utils/format';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner, EmptyState } from '../../components/CommonUI';

export default function ProductsPage() {
  const { user, hasPermission } = useAuth();
  const { toast } = useSystem();
  const isAdmin = user?.role === 'ADMIN';
  const showStock = isAdmin || hasPermission('products.stock.view') || hasPermission('inventory.view');

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [form, setForm] = useState({
    name: '', categoryId: '', buyingPrice: '', sellingPrice: '',
    quantity: '0', minQuantity: '5', commissionRate: '0',
    useProductCommissionRate: false, barcode: '', description: '', status: 'active',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        api.get('/products', { params: { search: search || undefined, categoryId: categoryFilter || undefined } }),
        api.get('/categories'),
      ]);
      setProducts(pRes.data.products || []);
      setCategories(cRes.data.categories || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [search, categoryFilter, toast]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setImageFile(null);
    setForm({
      name: '', categoryId: categories[0]?._id || '', buyingPrice: '', sellingPrice: '',
      quantity: '0', minQuantity: '5', commissionRate: '0',
      useProductCommissionRate: false, barcode: '', description: '', status: 'active',
    });
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setImageFile(null);
    setForm({
      name: p.name,
      categoryId: p.categoryId?._id || p.categoryId || '',
      buyingPrice: String(p.buyingPrice ?? ''),
      sellingPrice: String(p.sellingPrice ?? ''),
      quantity: String(p.quantity ?? '0'),
      minQuantity: String(p.minQuantity ?? '5'),
      commissionRate: String(p.commissionRate ?? '0'),
      useProductCommissionRate: Boolean(p.useProductCommissionRate),
      barcode: p.barcode || '',
      description: p.description || '',
      status: p.status,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (imageFile) fd.append('image', imageFile);

      if (editing) {
        await api.put(`/products/${editing._id}`, fd);
        toast('Product updated.', 'success');
      } else {
        await api.post('/products', fd);
        toast('Product added.', 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Products</h1>
          <p className="text-xs text-slate-500">All prices are denominated in ETB (single currency).</p>
        </div>
        {isAdmin && (
          <button onClick={openCreate} className="kayo-btn-primary">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="kayo-card p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, code, or barcode..."
            className="kayo-input ps-10"
          />
        </div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="kayo-input !w-auto min-w-[180px]">
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : products.length === 0 ? (
        <div className="kayo-card"><EmptyState icon={Package} title="No products found" /></div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Product</th>
                <th className="text-start px-4 py-3">Category</th>
                {isAdmin && <th className="text-end px-4 py-3">Buying / Avg Cost</th>}
                <th className="text-end px-4 py-3">Base Selling</th>
                {showStock && <th className="text-end px-4 py-3">Stock</th>}
                {isAdmin && <th className="text-end px-4 py-3">Comm. Rate</th>}
                <th className="text-center px-4 py-3">Status</th>
                {isAdmin && <th className="text-end px-4 py-3">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p._id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {p.imageUrl ? (
                        <img src={getImageUrl(p.imageUrl)} alt={p.name} className="w-10 h-10 rounded-lg object-cover border" />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-slate-800 flex items-center justify-center text-kayo-blue">
                          <Package className="w-5 h-5" />
                        </div>
                      )}
                      <div>
                        <p className="font-semibold">{p.name}</p>
                        <p className="text-xs text-slate-500 font-mono">{p.productCode}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">{p.categoryName}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-end text-xs">
                      <p className="font-semibold">{formatETB(p.buyingPrice, false)}</p>
                      <p className="text-slate-400">Avg: {formatETB(p.weightedAvgCost, false)}</p>
                    </td>
                  )}
                  <td className="px-4 py-3 text-end font-bold text-kayo-blue dark:text-blue-400">{formatETB(p.sellingPrice, false)}</td>
                  {showStock && (
                    <td className="px-4 py-3 text-end">
                      <span className={`kayo-badge ${
                        p.quantity <= 0
                          ? 'bg-rose-100 text-rose-700'
                          : p.quantity <= p.minQuantity
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {p.quantity}
                      </span>
                    </td>
                  )}
                  {isAdmin && (
                    <td className="px-4 py-3 text-end text-xs">
                      {p.useProductCommissionRate ? `${p.commissionRate}% (override)` : 'Cashier default'}
                    </td>
                  )}
                  <td className="px-4 py-3 text-center"><StatusBadge status={p.status} /></td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-end">
                      <button onClick={() => openEdit(p)} className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Product' : 'Add Product'} maxWidth="max-w-xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Product Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Category</label>
              <select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="kayo-input">
                <option value="">Select category</option>
                {categories.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="kayo-label">Buying Price (ETB)</label>
              <input type="number" step="0.01" min="0" required value={form.buyingPrice} onChange={(e) => setForm({ ...form, buyingPrice: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Base Selling Price (ETB)</label>
              <input type="number" step="0.01" min="0" required value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Min Stock Alert</label>
              <input type="number" min="0" value={form.minQuantity} onChange={(e) => setForm({ ...form, minQuantity: e.target.value })} className="kayo-input" />
            </div>
          </div>

          {!editing && (
            <div>
              <label className="kayo-label">Opening Quantity</label>
              <input type="number" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="kayo-input" />
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="kayo-label">Product Commission Rate (%)</label>
              <input type="number" step="0.1" min="0" max="100" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} className="kayo-input" />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.useProductCommissionRate}
                onChange={(e) => setForm({ ...form, useProductCommissionRate: e.target.checked })}
                className="rounded"
              />
              Override cashier default rate
            </label>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Barcode (optional)</label>
              <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="kayo-input">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label className="kayo-label">Product Image (JPEG/PNG/WEBP, max 5MB)</label>
            <input type="file" accept="image/*" onChange={(e) => setImageFile(e.target.files?.[0] || null)} className="kayo-input text-xs" />
          </div>

          <div>
            <label className="kayo-label">Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="kayo-input" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Product</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
