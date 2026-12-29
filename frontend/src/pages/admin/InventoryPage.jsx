import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Boxes, ClipboardList } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { formatETB } from '../../utils/format';
import Modal from '../../components/Modal';
import { StatusBadge, LoadingSpinner } from '../../components/CommonUI';

export default function InventoryPage() {
  const { user } = useAuth();
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const isAdmin = user?.role === 'ADMIN';

  const [tab, setTab] = useState('purchases');
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  const [invoiceFile, setInvoiceFile] = useState(null);

  const [purchaseForm, setPurchaseForm] = useState({
    productId: '', supplierId: '', supplierName: '', quantity: '', buyingPricePerUnit: '',
    additionalCost: '0', paymentStatus: 'paid', paidAmount: '', dueDate: '',
    paymentMethod: 'cash', notes: '',
  });
  const [adjForm, setAdjForm] = useState({ productId: '', type: 'damage', quantity: '1', reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, purRes, mRes] = await Promise.all([
        api.get('/products'),
        api.get('/inventory/purchases'),
        api.get('/inventory/movements'),
      ]);
      setProducts(pRes.data.products || []);
      setPurchases(purRes.data.purchases || []);
      setMovements(mRes.data.movements || []);
      try {
        const sRes = await api.get('/suppliers');
        setSuppliers(sRes.data.suppliers || []);
      } catch {
        setSuppliers([]);
      }
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const handlePurchase = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      Object.entries(purchaseForm).forEach(([k, v]) => {
        if (v !== '' && v !== null) fd.append(k, v);
      });
      if (invoiceFile) fd.append('invoice', invoiceFile);
      await api.post('/inventory/purchases', fd);
      toast('Stock purchase recorded and inventory updated!', 'success');
      setPurchaseOpen(false);
      setInvoiceFile(null);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const handleAdjustment = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/adjustments', adjForm);
      toast('Stock adjustment logged.', 'success');
      setAdjOpen(false);
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const estTotal =
    (Number(purchaseForm.quantity) || 0) * (Number(purchaseForm.buyingPricePerUnit) || 0) +
    (Number(purchaseForm.additionalCost) || 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold">Inventory & Stock Purchases</h1>
          <p className="text-xs text-slate-500">Append-only stock ledger. Historical purchase costs are permanently preserved.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setAdjForm({ productId: products[0]?._id || '', type: 'damage', quantity: '1', reason: '' }); setAdjOpen(true); }} className="kayo-btn-secondary">
            <ClipboardList className="w-4 h-4" /> Adjust / Damaged
          </button>
          <button onClick={() => { setPurchaseForm({ ...purchaseForm, productId: products[0]?._id || '', supplierId: suppliers[0]?._id || '' }); setPurchaseOpen(true); }} className="kayo-btn-primary">
            <Plus className="w-4 h-4" /> Add Stock Purchase
          </button>
        </div>
      </div>

      <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
        <button onClick={() => setTab('purchases')} className={`px-4 py-1.5 rounded-lg text-xs font-bold ${tab === 'purchases' ? 'bg-kayo-blue text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          Purchase History ({purchases.length})
        </button>
        <button onClick={() => setTab('movements')} className={`px-4 py-1.5 rounded-lg text-xs font-bold ${tab === 'movements' ? 'bg-kayo-blue text-white' : 'text-slate-600 dark:text-slate-300'}`}>
          Inventory Movements ({movements.length})
        </button>
      </div>

      {loading ? <LoadingSpinner /> : tab === 'purchases' ? (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">PO #</th>
                <th className="text-start px-4 py-3">Product</th>
                <th className="text-start px-4 py-3">Supplier</th>
                <th className="text-end px-4 py-3">Qty</th>
                <th className="text-end px-4 py-3">Unit Cost</th>
                <th className="text-end px-4 py-3">Total Cost</th>
                {isAdmin && <th className="text-center px-4 py-3">Payment</th>}
                <th className="text-start px-4 py-3">Recorded By</th>
              </tr>
            </thead>
            <tbody>
              {purchases.map((p) => (
                <tr key={p._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-3 font-mono text-xs font-bold">{p.purchaseNumber}</td>
                  <td className="px-4 py-3 font-semibold">{p.productName}</td>
                  <td className="px-4 py-3 text-xs">{p.supplierName}</td>
                  <td className="px-4 py-3 text-end font-bold">{p.quantity}</td>
                  <td className="px-4 py-3 text-end text-xs">{formatETB(p.buyingPricePerUnit, false)}</td>
                  <td className="px-4 py-3 text-end font-bold text-kayo-blue dark:text-blue-400">{formatETB(p.totalPurchaseCost, false)}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-center">
                      <StatusBadge status={p.paymentStatus} />
                      {p.outstandingAmount > 0 && (
                        <p className="text-[11px] text-rose-600 mt-0.5">Due: {formatETB(p.outstandingAmount, false)}</p>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {p.recordedBy?.fullName || '—'}
                    <div>{formatDateTime(p.purchaseDate)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Product</th>
                <th className="text-start px-4 py-3">Type</th>
                <th className="text-end px-4 py-3">Delta</th>
                <th className="text-end px-4 py-3">Before → After</th>
                <th className="text-start px-4 py-3">Reason</th>
                <th className="text-start px-4 py-3">By / Time</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m._id} className="border-t border-slate-100 dark:border-slate-800 text-xs">
                  <td className="px-4 py-2.5 font-semibold">{m.productName}</td>
                  <td className="px-4 py-2.5"><span className="kayo-badge bg-slate-100 dark:bg-slate-800 uppercase">{m.type.replace('_', ' ')}</span></td>
                  <td className={`px-4 py-2.5 text-end font-bold ${m.quantityDelta >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {m.quantityDelta >= 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="px-4 py-2.5 text-end">{m.quantityBefore} → {m.quantityAfter}</td>
                  <td className="px-4 py-2.5 text-slate-500">{m.reason}</td>
                  <td className="px-4 py-2.5 text-slate-500">{m.recordedBy?.fullName} · {formatDateTime(m.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Stock Purchase Modal */}
      <Modal open={purchaseOpen} onClose={() => setPurchaseOpen(false)} title="Record Stock Purchase" maxWidth="max-w-xl">
        <form onSubmit={handlePurchase} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Product</label>
              <select required value={purchaseForm.productId} onChange={(e) => setPurchaseForm({ ...purchaseForm, productId: e.target.value })} className="kayo-input">
                <option value="">Select product</option>
                {products.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.productCode})</option>)}
              </select>
            </div>
            <div>
              <label className="kayo-label">Supplier</label>
              <select value={purchaseForm.supplierId} onChange={(e) => setPurchaseForm({ ...purchaseForm, supplierId: e.target.value })} className="kayo-input">
                <option value="">General Supplier</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="kayo-label">Quantity</label>
              <input type="number" min="1" required value={purchaseForm.quantity} onChange={(e) => setPurchaseForm({ ...purchaseForm, quantity: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Buying Price / Unit (ETB)</label>
              <input type="number" step="0.01" min="0" required value={purchaseForm.buyingPricePerUnit} onChange={(e) => setPurchaseForm({ ...purchaseForm, buyingPricePerUnit: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Additional Cost (ETB)</label>
              <input type="number" step="0.01" min="0" value={purchaseForm.additionalCost} onChange={(e) => setPurchaseForm({ ...purchaseForm, additionalCost: e.target.value })} className="kayo-input" />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-xs font-bold flex justify-between text-kayo-blue dark:text-blue-300">
            <span>Total Capitalized Cost:</span>
            <span>{formatETB(estTotal)}</span>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="kayo-label">Payment Status</label>
              <select value={purchaseForm.paymentStatus} onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentStatus: e.target.value })} className="kayo-input">
                <option value="paid">Paid</option>
                <option value="partially_paid">Partially Paid</option>
                <option value="unpaid">Unpaid (Credit)</option>
              </select>
            </div>
            {purchaseForm.paymentStatus === 'partially_paid' && (
              <div>
                <label className="kayo-label">Amount Paid Now (ETB)</label>
                <input type="number" step="0.01" min="0" required value={purchaseForm.paidAmount} onChange={(e) => setPurchaseForm({ ...purchaseForm, paidAmount: e.target.value })} className="kayo-input" />
              </div>
            )}
            {purchaseForm.paymentStatus !== 'paid' && (
              <div>
                <label className="kayo-label">Due Date (Payable)</label>
                <input type="date" value={purchaseForm.dueDate} onChange={(e) => setPurchaseForm({ ...purchaseForm, dueDate: e.target.value })} className="kayo-input" />
              </div>
            )}
            <div>
              <label className="kayo-label">Payment Method</label>
              <select value={purchaseForm.paymentMethod} onChange={(e) => setPurchaseForm({ ...purchaseForm, paymentMethod: e.target.value })} className="kayo-input">
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="mobile_payment">Mobile Payment</option>
                <option value="credit">Credit</option>
              </select>
            </div>
          </div>

          <div>
            <label className="kayo-label">Invoice / Receipt Attachment (optional)</label>
            <input type="file" accept="image/*,.pdf" onChange={(e) => setInvoiceFile(e.target.files?.[0] || null)} className="kayo-input text-xs" />
          </div>

          <div>
            <label className="kayo-label">Notes</label>
            <textarea rows={2} value={purchaseForm.notes} onChange={(e) => setPurchaseForm({ ...purchaseForm, notes: e.target.value })} className="kayo-input" />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPurchaseOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Stock Purchase</button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal open={adjOpen} onClose={() => setAdjOpen(false)} title="Record Stock Adjustment / Damaged">
        <form onSubmit={handleAdjustment} className="space-y-4">
          <div>
            <label className="kayo-label">Product</label>
            <select required value={adjForm.productId} onChange={(e) => setAdjForm({ ...adjForm, productId: e.target.value })} className="kayo-input">
              {products.map((p) => <option key={p._id} value={p._id}>{p.name} ({p.quantity ?? '?'} in stock)</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Type</label>
              <select value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })} className="kayo-input">
                <option value="damage">Damaged (−)</option>
                <option value="missing">Missing (−)</option>
                <option value="adjustment_out">Correction Out (−)</option>
                <option value="adjustment_in">Correction In (+)</option>
              </select>
            </div>
            <div>
              <label className="kayo-label">Quantity</label>
              <input type="number" min="1" required value={adjForm.quantity} onChange={(e) => setAdjForm({ ...adjForm, quantity: e.target.value })} className="kayo-input" />
            </div>
          </div>
          <div>
            <label className="kayo-label">Reason (required)</label>
            <textarea required rows={2} value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="kayo-input" placeholder="Explain the adjustment or damage..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjOpen(false)} className="kayo-btn-secondary">Cancel</button>
            <button type="submit" className="kayo-btn-primary">Save Adjustment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
