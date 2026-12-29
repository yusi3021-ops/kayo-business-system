import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Archive, Tags } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import Modal from '../../components/Modal';
import { StatusBadge, EmptyState, LoadingSpinner } from '../../components/CommonUI';

export default function CategoriesPage() {
  const { toast } = useSystem();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', description: '', parentId: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/categories?includeArchived=true');
      setCategories(data.categories || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', description: '', parentId: '' });
    setModalOpen(true);
  };

  const openEdit = (cat) => {
    setEditing(cat);
    setForm({ name: cat.name, description: cat.description || '', parentId: cat.parentId || '' });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form, parentId: form.parentId || null };
      if (editing) {
        await api.put(`/categories/${editing._id}`, payload);
        toast('Category updated.', 'success');
      } else {
        await api.post('/categories', payload);
        toast('Category created.', 'success');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const toggleArchive = async (cat) => {
    try {
      const status = cat.status === 'active' ? 'archived' : 'active';
      await api.put(`/categories/${cat._id}`, { status });
      toast(`Category ${status}.`, 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Categories</h1>
          <p className="text-xs text-slate-500">Organize products into categories, subcategories, and groups.</p>
        </div>
        <button onClick={openCreate} className="kayo-btn-primary">
          <Plus className="w-4 h-4" /> Add Category
        </button>
      </div>

      <div className="kayo-card overflow-hidden">
        {categories.length === 0 ? (
          <EmptyState icon={Tags} title="No categories yet" description="Create your first product category to begin." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="text-start px-5 py-3">Name</th>
                  <th className="text-start px-5 py-3">Description</th>
                  <th className="text-end px-5 py-3">Products</th>
                  <th className="text-center px-5 py-3">Status</th>
                  <th className="text-end px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c._id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3 font-semibold">{c.name}</td>
                    <td className="px-5 py-3 text-slate-500 text-xs">{c.description || '—'}</td>
                    <td className="px-5 py-3 text-end font-semibold">{c.productCount || 0}</td>
                    <td className="px-5 py-3 text-center"><StatusBadge status={c.status} /></td>
                    <td className="px-5 py-3 text-end space-x-2">
                      <button onClick={() => openEdit(c)} className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs"><Edit2 className="w-3.5 h-3.5" /></button>
                      <button onClick={() => toggleArchive(c)} className="kayo-btn-secondary !px-2.5 !py-1.5 text-xs" title="Archive/Restore">
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Category' : 'New Category'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="kayo-label">Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="kayo-input" />
          </div>
          <div>
            <label className="kayo-label">Parent Category (optional subcategory)</label>
            <select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className="kayo-input">
              <option value="">None (Top-level)</option>
              {categories.filter((c) => !editing || c._id !== editing._id).map((c) => (
                <option key={c._id} value={c._id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="kayo-label">Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="kayo-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Category</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
