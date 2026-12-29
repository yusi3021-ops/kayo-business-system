import React from 'react';
import { Printer, CheckCircle2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from './Modal';
import { formatETB } from '../utils/format';
import { useLanguage } from '../context/LanguageContext';
import { useSystem } from '../context/SystemContext';

export default function ReceiptModal({ open, onClose, sale, showCommission = false }) {
  const { t } = useTranslation();
  const { formatDateTime } = useLanguage();
  const { systemName } = useSystem();

  if (!sale) return null;

  return (
    <Modal open={open} onClose={onClose} title={t('pos.saleSuccess')} maxWidth="max-w-md">
      <div className="text-center mb-4 no-print">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2">
          <CheckCircle2 className="w-7 h-7" />
        </div>
      </div>

      <div id="kayo-receipt" className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 text-sm space-y-3 bg-white dark:bg-slate-950">
        <div className="text-center border-b border-dashed border-slate-300 pb-3">
          <h4 className="font-extrabold text-base text-kayo-blue dark:text-blue-400">{systemName}</h4>
          <p className="text-xs text-slate-500">{t('app.tagline')}</p>
          <p className="mt-2 font-mono text-xs font-bold">{sale.receiptNumber}</p>
          <p className="text-xs text-slate-500">{formatDateTime(sale.saleDate)}</p>
        </div>

        <div className="text-xs space-y-1">
          <div className="flex justify-between">
            <span className="text-slate-500">Cashier:</span>
            <span className="font-semibold">{sale.cashierName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Customer:</span>
            <span className="font-semibold">{sale.customerName || 'Walk-in Customer'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">{t('pos.paymentMethod')}:</span>
            <span className="font-semibold uppercase">{String(sale.paymentMethod || '').replace('_', ' ')}</span>
          </div>
        </div>

        <div className="border-t border-b border-dashed border-slate-300 py-2 space-y-1.5">
          {(sale.items || []).map((it, idx) => (
            <div key={idx} className="flex justify-between text-xs gap-2">
              <div className="min-w-0">
                <p className="font-semibold truncate">{it.productName}</p>
                <p className="text-slate-500">
                  {it.quantity} × {formatETB(it.actualSellingPrice)}
                </p>
              </div>
              <span className="font-bold shrink-0">{formatETB(it.lineNetTotal)}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-xs">
          {sale.totalDiscount > 0 && (
            <div className="flex justify-between text-rose-600">
              <span>{t('pos.discount')}:</span>
              <span>-{formatETB(sale.totalDiscount)}</span>
            </div>
          )}
          {sale.additionalCharges > 0 && (
            <div className="flex justify-between">
              <span>{t('pos.charges')}:</span>
              <span>+{formatETB(sale.additionalCharges)}</span>
            </div>
          )}
          <div className="flex justify-between font-extrabold text-base pt-1 border-t border-slate-200 dark:border-slate-800">
            <span>TOTAL</span>
            <span>{formatETB(sale.totalAmount)}</span>
          </div>
          <div className="flex justify-between text-slate-600 dark:text-slate-400">
            <span>{t('pos.received')}:</span>
            <span>{formatETB(sale.amountReceived)}</span>
          </div>
          <div className="flex justify-between text-slate-600 dark:text-slate-400">
            <span>{t('pos.change')}:</span>
            <span>{formatETB(sale.changeGiven)}</span>
          </div>
          {showCommission && typeof sale.totalCommission === 'number' && sale.totalCommission > 0 && (
            <div className="flex justify-between text-kayo-blue dark:text-blue-400 font-semibold pt-1">
              <span>{t('pos.commission')}:</span>
              <span>{formatETB(sale.totalCommission)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 mt-4 no-print">
        <button onClick={() => window.print()} className="kayo-btn-primary flex-1">
          <Printer className="w-4 h-4" />
          {t('common.print')}
        </button>
        <button onClick={onClose} className="kayo-btn-secondary flex-1">
          {t('common.close')}
        </button>
      </div>
    </Modal>
  );
}
