import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Plus, Minus, Trash2, ShoppingCart, Package, CheckCircle2, WifiOff } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useSystem } from '../../context/SystemContext';
import { formatETB, roundETB, getImageUrl } from '../../utils/format';
import { enqueueOfflineSale } from '../../utils/offlineQueue';
import ReceiptModal from '../../components/ReceiptModal';
import { LoadingSpinner } from '../../components/CommonUI';

/**
 * Exact 16-step POS Sale Screen:
 * 1. Select products  2. Enter qty  3. Check available stock  4. Display base selling price
 * 5. Enter actual selling price (if authorized)  6. Calc additional amount  7. Calc commission
 * 8. Calc discounts & additional charges  9. Select payment method  10. Enter money received
 * 11. Calc balance/change  12. Submit  13. Save txn  14. Decrease stock  15. Record commission
 * 16. Show printable receipt!
 */
export default function NewSalePage() {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const { online, toast, refreshPendingQueue } = useSystem();

  const canOverridePrice = hasPermission('sales.override_price');
  const canDiscount = hasPermission('sales.apply_discount');
  const canSeeStock = user?.role === 'ADMIN' || hasPermission('products.stock.view');
  const canSeeCommRate = user?.role === 'ADMIN' || hasPermission('commission.rate.view');
  const canSeeCommAmt = user?.role === 'ADMIN' || hasPermission('commission.amount.view');

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderDiscount, setOrderDiscount] = useState('0');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [splitBreakdown, setSplitBreakdown] = useState({ cash: '0', bank_transfer: '0', mobile_payment: '0' });
  const [amountReceived, setAmountReceived] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState(null);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/products');
      setProducts(data.products || []);
    } catch (err) {
      toast(getApiError(err, 'Could not load products.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadProducts(); }, []);

  const filteredProducts = useMemo(() => {
    if (!search.trim()) return products;
    const q = search.toLowerCase();
    return products.filter(
      (p) => p.name.toLowerCase().includes(q) || p.productCode.toLowerCase().includes(q) || (p.barcode || '').toLowerCase().includes(q)
    );
  }, [products, search]);

  const addToCart = (product) => {
    if (canSeeStock && product.quantity <= 0) {
      return toast(t('pos.insufficientStock'), 'error');
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product._id === product._id);
      if (existing) {
        if (canSeeStock && existing.quantity + 1 > product.quantity) {
          toast(`${t('pos.insufficientStock')} (${product.quantity} max)`, 'warning');
          return prev;
        }
        return prev.map((i) =>
          i.product._id === product._id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      const effRate = product.useProductCommissionRate ? product.commissionRate : (user?.commissionRate || 0);
      return [
        ...prev,
        {
          product,
          quantity: 1,
          actualSellingPrice: String(product.sellingPrice),
          discount: '0',
          commissionRate: effRate || 0,
        },
      ];
    });
  };

  const updateCartItem = (productId, field, value) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.product._id !== productId) return item;
        if (field === 'quantity') {
          const q = Math.max(1, Math.floor(Number(value) || 1));
          if (canSeeStock && q > item.product.quantity) {
            toast(`${t('pos.insufficientStock')} (${item.product.quantity} max)`, 'warning');
            return { ...item, quantity: item.product.quantity };
          }
          return { ...item, quantity: q };
        }
        return { ...item, [field]: value };
      })
    );
  };

  const removeFromCart = (productId) => setCart((prev) => prev.filter((i) => i.product._id !== productId));

  // Real-time financial calculation matching exact backend formulas
  const totals = useMemo(() => {
    let subtotalBase = 0;
    let subtotalActual = 0;
    let totalAdditional = 0;
    let totalCommission = 0;
    let lineDiscounts = 0;

    for (const item of cart) {
      const qty = item.quantity;
      const base = item.product.sellingPrice;
      const actual = canOverridePrice ? Math.max(base, Number(item.actualSellingPrice) || base) : base;
      const addPerUnit = Math.max(0, roundETB(actual - base));
      const addTotal = roundETB(addPerUnit * qty);
      const comm = roundETB(addTotal * ((item.commissionRate || 0) / 100));
      const lDisc = canDiscount ? Math.max(0, Number(item.discount) || 0) : 0;

      subtotalBase += base * qty;
      subtotalActual += actual * qty;
      totalAdditional += addTotal;
      totalCommission += comm;
      lineDiscounts += lDisc;
    }

    const totalDiscount = roundETB(lineDiscounts + (canDiscount ? Math.max(0, Number(orderDiscount) || 0) : 0));
    const charges = roundETB(Math.max(0, Number(additionalCharges) || 0));
    const grandTotal = Math.max(0, roundETB(subtotalActual - totalDiscount + charges));

    const splitSum = roundETB(
      (Number(splitBreakdown.cash) || 0) +
      (Number(splitBreakdown.bank_transfer) || 0) +
      (Number(splitBreakdown.mobile_payment) || 0)
    );
    const received = paymentMethod === 'split' ? splitSum : Number(amountReceived) || 0;
    const change = roundETB(Math.max(0, received - grandTotal));

    return {
      subtotalBase: roundETB(subtotalBase),
      subtotalActual: roundETB(subtotalActual),
      totalAdditional: roundETB(totalAdditional),
      totalCommission: roundETB(totalCommission),
      totalDiscount,
      charges,
      grandTotal,
      received: roundETB(received),
      change,
    };
  }, [cart, orderDiscount, additionalCharges, paymentMethod, splitBreakdown, amountReceived, canOverridePrice, canDiscount]);

  const handleSubmitSale = async (e) => {
    e.preventDefault();
    if (cart.length === 0) return toast('Add at least one product to the cart.', 'warning');
    if (totals.received + 0.01 < totals.grandTotal) {
      return toast('Money received is less than total amount.', 'error');
    }

    const payload = {
      idempotencyKey: `pos-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      items: cart.map((i) => ({
        productId: i.product._id,
        quantity: i.quantity,
        actualSellingPrice: Number(i.actualSellingPrice) || i.product.sellingPrice,
        discount: Number(i.discount) || 0,
      })),
      paymentMethod,
      splitBreakdown: {
        cash: Number(splitBreakdown.cash) || 0,
        bank_transfer: Number(splitBreakdown.bank_transfer) || 0,
        mobile_payment: Number(splitBreakdown.mobile_payment) || 0,
      },
      amountReceived: totals.received,
      orderDiscount: Number(orderDiscount) || 0,
      additionalCharges: Number(additionalCharges) || 0,
      customerName,
      customerPhone,
    };

    // Offline guardrail: queue as PENDING (never claim finalized against stale stock!)
    if (!online) {
      enqueueOfflineSale(payload);
      refreshPendingQueue();
      setCart([]);
      setAmountReceived('');
      toast('Saved as PENDING offline sale. Will verify stock & sync automatically when online.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post('/sales', payload);
      setReceiptSale(data.sale);
      setCart([]);
      setAmountReceived('');
      setOrderDiscount('0');
      setAdditionalCharges('0');
      toast(t('pos.saleSuccess'), 'success');
      loadProducts();
    } catch (err) {
      toast(getApiError(err, 'Sale failed.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid xl:grid-cols-5 gap-5">
      {/* Product Picker */}
      <div className="xl:col-span-3 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold flex items-center gap-2">
            <ShoppingCart className="w-6 h-6 text-kayo-blue" /> {t('nav.newSale')}
          </h1>
          {!online && (
            <span className="kayo-badge bg-amber-100 text-amber-800">
              <WifiOff className="w-3.5 h-3.5" /> Offline Mode (PENDING)
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-3.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common.search')}
            className="kayo-input ps-10 py-3"
          />
        </div>

        {loading ? <LoadingSpinner /> : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[68vh] overflow-y-auto pe-1">
            {filteredProducts.map((p) => {
              const out = canSeeStock && p.quantity <= 0;
              return (
                <motion.button
                  key={p._id}
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() => addToCart(p)}
                  disabled={out}
                  className={`kayo-card p-3 text-start flex flex-col gap-2 transition-all ${
                    out ? 'opacity-50 cursor-not-allowed' : 'hover:border-kayo-blue hover:shadow-cardHover'
                  }`}
                >
                  {p.imageUrl ? (
                    <img src={getImageUrl(p.imageUrl)} alt={p.name} className="w-full h-24 rounded-xl object-cover" />
                  ) : (
                    <div className="w-full h-24 rounded-xl bg-blue-50 dark:bg-slate-800 flex items-center justify-center text-kayo-blue">
                      <Package className="w-8 h-8" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-xs truncate">{p.name}</p>
                    <p className="text-[11px] text-slate-400 font-mono">{p.productCode}</p>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-auto">
                    <span className="font-extrabold text-sm text-kayo-blue dark:text-blue-400">
                      {formatETB(p.sellingPrice, false)}
                    </span>
                    {canSeeStock && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        p.quantity <= 0 ? 'bg-rose-100 text-rose-700' : p.quantity <= p.minQuantity ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {p.quantity}
                      </span>
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Sale Cart & Payment Panel */}
      <form onSubmit={handleSubmitSale} className="xl:col-span-2 kayo-card p-5 flex flex-col gap-4 h-fit sticky top-20">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-extrabold text-base">{t('pos.cart')} ({cart.length})</h2>
          {cart.length > 0 && (
            <button type="button" onClick={() => setCart([])} className="text-xs text-rose-600 font-semibold hover:underline">
              Clear
            </button>
          )}
        </div>

        <div className="space-y-3 max-h-64 overflow-y-auto pe-1">
          <AnimatePresence>
            {cart.map((item) => {
              const base = item.product.sellingPrice;
              const actual = canOverridePrice ? Math.max(base, Number(item.actualSellingPrice) || base) : base;
              const addAmt = roundETB((actual - base) * item.quantity);
              const comm = roundETB(addAmt * ((item.commissionRate || 0) / 100));
              return (
                <motion.div
                  key={item.product._id}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold truncate">{item.product.name}</p>
                    <button type="button" onClick={() => removeFromCart(item.product._id)} className="text-rose-500">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{t('pos.basePrice')}: {formatETB(base, false)}</span>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={() => updateCartItem(item.product._id, 'quantity', item.quantity - 1)} className="w-6 h-6 rounded-lg bg-white dark:bg-slate-700 flex items-center justify-center"><Minus className="w-3 h-3" /></button>
                      <span className="w-7 text-center font-bold">{item.quantity}</span>
                      <button type="button" onClick={() => updateCartItem(item.product._id, 'quantity', item.quantity + 1)} className="w-6 h-6 rounded-lg bg-white dark:bg-slate-700 flex items-center justify-center"><Plus className="w-3 h-3" /></button>
                    </div>
                  </div>
                  {canOverridePrice && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] text-slate-500">{t('pos.actualPrice')} (≥ {base})</label>
                        <input
                          type="number" step="0.01" min={base}
                          value={item.actualSellingPrice}
                          onChange={(e) => updateCartItem(item.product._id, 'actualSellingPrice', e.target.value)}
                          className="kayo-input !py-1 text-xs"
                        />
                      </div>
                      {canDiscount && (
                        <div>
                          <label className="text-[10px] text-slate-500">{t('pos.discount')} (ETB)</label>
                          <input
                            type="number" step="0.01" min="0"
                            value={item.discount}
                            onChange={(e) => updateCartItem(item.product._id, 'discount', e.target.value)}
                            className="kayo-input !py-1 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  )}
                  {(addAmt > 0 && (canSeeCommAmt || canSeeCommRate)) && (
                    <div className="flex justify-between text-[11px] text-kayo-blue dark:text-blue-400 font-semibold">
                      <span>{t('pos.additional')}: +{formatETB(addAmt, false)}</span>
                      {canSeeCommAmt && <span>{t('pos.commission')}{canSeeCommRate ? ` (${item.commissionRate}%)` : ''}: {formatETB(comm, false)}</span>}
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
          {cart.length === 0 && <p className="text-center text-xs text-slate-400 py-8">Tap a product to start selling</p>}
        </div>

        {/* Totals & Discounts */}
        <div className="grid grid-cols-2 gap-2">
          {canDiscount && (
            <div>
              <label className="kayo-label">{t('pos.discount')} (ETB)</label>
              <input type="number" step="0.01" min="0" value={orderDiscount} onChange={(e) => setOrderDiscount(e.target.value)} className="kayo-input !py-1.5 text-xs" />
            </div>
          )}
          <div>
            <label className="kayo-label">{t('pos.charges')} (ETB)</label>
            <input type="number" step="0.01" min="0" value={additionalCharges} onChange={(e) => setAdditionalCharges(e.target.value)} className="kayo-input !py-1.5 text-xs" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer name" className="kayo-input !py-1.5 text-xs" />
          <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Phone (opt)" className="kayo-input !py-1.5 text-xs" />
        </div>

        {/* Payment Method */}
        <div>
          <label className="kayo-label">{t('pos.paymentMethod')}</label>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { id: 'cash', label: t('pos.cash') },
              { id: 'bank_transfer', label: t('pos.bank') },
              { id: 'mobile_payment', label: t('pos.mobile') },
              { id: 'split', label: t('pos.split') },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setPaymentMethod(m.id)}
                className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                  paymentMethod === m.id
                    ? 'bg-kayo-blue text-white border-kayo-blue'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {paymentMethod === 'split' ? (
          <div className="grid grid-cols-3 gap-2">
            <div><label className="text-[10px] text-slate-500">{t('pos.cash')}</label><input type="number" min="0" value={splitBreakdown.cash} onChange={(e) => setSplitBreakdown({ ...splitBreakdown, cash: e.target.value })} className="kayo-input !py-1.5 text-xs" /></div>
            <div><label className="text-[10px] text-slate-500">{t('pos.bank')}</label><input type="number" min="0" value={splitBreakdown.bank_transfer} onChange={(e) => setSplitBreakdown({ ...splitBreakdown, bank_transfer: e.target.value })} className="kayo-input !py-1.5 text-xs" /></div>
            <div><label className="text-[10px] text-slate-500">{t('pos.mobile')}</label><input type="number" min="0" value={splitBreakdown.mobile_payment} onChange={(e) => setSplitBreakdown({ ...splitBreakdown, mobile_payment: e.target.value })} className="kayo-input !py-1.5 text-xs" /></div>
          </div>
        ) : (
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="kayo-label !mb-0">{t('pos.received')}</label>
              <button type="button" onClick={() => setAmountReceived(String(totals.grandTotal))} className="text-[11px] font-bold text-kayo-blue hover:underline">
                Exact ({formatETB(totals.grandTotal, false)})
              </button>
            </div>
            <input type="number" step="0.01" min="0" required value={amountReceived} onChange={(e) => setAmountReceived(e.target.value)} className="kayo-input font-bold text-base" placeholder="0.00" />
          </div>
        )}

        {/* Summary */}
        <div className="p-3.5 rounded-xl bg-slate-900 text-white space-y-1.5 text-xs">
          {canSeeCommAmt && totals.totalCommission > 0 && (
            <div className="flex justify-between text-blue-300">
              <span>{t('pos.commission')}</span>
              <span className="font-bold">{formatETB(totals.totalCommission)}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-extrabold">
            <span>TOTAL</span>
            <span>{formatETB(totals.grandTotal)}</span>
          </div>
          <div className="flex justify-between text-emerald-300 font-semibold">
            <span>{t('pos.change')}</span>
            <span>{formatETB(totals.change)}</span>
          </div>
        </div>

        <button type="submit" disabled={submitting || cart.length === 0} className="kayo-btn-primary w-full py-3.5 text-base">
          <CheckCircle2 className="w-5 h-5" />
          {!online ? t('pos.queueOffline') : submitting ? 'Saving...' : t('pos.completeSale')}
        </button>
      </form>

      <ReceiptModal open={Boolean(receiptSale)} onClose={() => setReceiptSale(null)} sale={receiptSale} showCommission={canSeeCommAmt} />
    </div>
  );
}
