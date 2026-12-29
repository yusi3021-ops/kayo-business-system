import React, { useState, useEffect } from 'react';
import { Settings, Lock, Clock, Globe, Shield, Download, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSystem } from '../../context/SystemContext';
import { LoadingSpinner } from '../../components/CommonUI';

export default function SettingsPage() {
  const { t } = useTranslation();
  const { refreshBusiness } = useAuth();
  const { lang, setLang, calendarPref, setCalendarPref } = useLanguage();
  const { toast } = useSystem();

  const [loading, setLoading] = useState(true);
  const [adminInfo, setAdminInfo] = useState({});
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [bizForm, setBizForm] = useState({
    systemName: 'Kayo Business System',
    businessDayStart: '18:00',
    businessDayEnd: '18:00',
    defaultLanguage: 'am',
    preferredCalendar: 'auto',
    cogsMethod: 'weighted_average',
    unusualDiscountPercent: 15,
    supplierReminderDays: 3,
  });
  const [pwForm, setPwForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });
  const [googleToken, setGoogleToken] = useState('');
  const [twoFA, setTwoFA] = useState({ qrDataUrl: null, secret: null, code: '' });

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/settings');
      setAdminInfo(data.admin || {});
      setGoogleConfigured(Boolean(data.googleConfigured));
      const b = data.business || {};
      setBizForm({
        systemName: b.systemName || 'Kayo Business System',
        businessDayStart: b.businessDayStart || '18:00',
        businessDayEnd: b.businessDayEnd || '18:00',
        defaultLanguage: b.defaultLanguage || 'am',
        preferredCalendar: b.preferredCalendar || 'auto',
        cogsMethod: b.cogsMethod || 'weighted_average',
        unusualDiscountPercent: b.unusualDiscountPercent ?? 15,
        supplierReminderDays: b.supplierReminderDays ?? 3,
      });
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const saveBusiness = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.put('/settings/business', bizForm);
      refreshBusiness(data.business);
      setLang(bizForm.defaultLanguage);
      setCalendarPref(bizForm.preferredCalendar);
      toast(data.message, 'success');
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) return toast('New passwords do not match.', 'error');
    try {
      const { data } = await api.post('/auth/change-password', {
        oldPassword: pwForm.oldPassword,
        newPassword: pwForm.newPassword,
      });
      if (data.accessToken) localStorage.setItem('kayo_access_token', data.accessToken);
      if (data.refreshToken) localStorage.setItem('kayo_refresh_token', data.refreshToken);
      toast('Admin password updated securely.', 'success');
      setPwForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const linkGoogle = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/settings/google/link', { idToken: googleToken });
      if (data.accessToken) localStorage.setItem('kayo_access_token', data.accessToken);
      if (data.refreshToken) localStorage.setItem('kayo_refresh_token', data.refreshToken);
      toast(data.message, 'success');
      setGoogleToken('');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const unlinkGoogle = async () => {
    try {
      await api.post('/settings/google/unlink');
      toast('Google account unlinked.', 'success');
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const start2FA = async () => {
    try {
      const { data } = await api.post('/settings/2fa/setup');
      setTwoFA({ qrDataUrl: data.qrDataUrl, secret: data.secret, code: '' });
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const enable2FA = async () => {
    try {
      await api.post('/settings/2fa/enable', { code: twoFA.code });
      toast('2FA enabled!', 'success');
      setTwoFA({ qrDataUrl: null, secret: null, code: '' });
      load();
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  const exportBackup = async () => {
    try {
      const res = await api.get('/settings/backup/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `kayo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast('Backup exported.', 'success');
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-extrabold flex items-center gap-2"><Settings className="w-6 h-6 text-kayo-blue" /> {t('settings.title')}</h1>
        <p className="text-xs text-slate-500">All changes are secured and recorded in the audit trail immediately.</p>
      </div>

      {/* 1. System Name & 2. Flexible Business-Day Times + Language/Calendar/COGS */}
      <form onSubmit={saveBusiness} className="kayo-card p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <Clock className="w-5 h-5 text-kayo-blue" />
          <h2 className="font-bold">{t('settings.systemName')} & {t('settings.businessDayTimes')}</h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="kayo-label">{t('settings.systemName')}</label>
            <input required value={bizForm.systemName} onChange={(e) => setBizForm({ ...bizForm, systemName: e.target.value })} className="kayo-input" />
            <p className="text-[11px] text-slate-500 mt-1">Updates dashboard, navigation, receipts, reports, and notifications without altering any data.</p>
          </div>

          <div>
            <label className="kayo-label">{t('settings.startTime')} (Addis Ababa — incl. 00:00)</label>
            <input type="time" required value={bizForm.businessDayStart} onChange={(e) => setBizForm({ ...bizForm, businessDayStart: e.target.value })} className="kayo-input" />
          </div>
          <div>
            <label className="kayo-label">{t('settings.endTime')} (Addis Ababa — incl. 00:00)</label>
            <input type="time" required value={bizForm.businessDayEnd} onChange={(e) => setBizForm({ ...bizForm, businessDayEnd: e.target.value })} className="kayo-input" />
          </div>

          <div>
            <label className="kayo-label flex items-center gap-1"><Globe className="w-3.5 h-3.5" /> {t('settings.language')}</label>
            <select value={bizForm.defaultLanguage} onChange={(e) => setBizForm({ ...bizForm, defaultLanguage: e.target.value })} className="kayo-input">
              <option value="am">አማርኛ (Amharic - Default)</option>
              <option value="en">English</option>
              <option value="ar">العربية (Arabic RTL)</option>
            </select>
          </div>
          <div>
            <label className="kayo-label">{t('settings.calendar')}</label>
            <select value={bizForm.preferredCalendar} onChange={(e) => setBizForm({ ...bizForm, preferredCalendar: e.target.value })} className="kayo-input">
              <option value="auto">{t('settings.autoCalendar')}</option>
              <option value="ethiopian">{t('settings.ethiopian')}</option>
              <option value="gregorian">{t('settings.gregorian')}</option>
            </select>
          </div>

          <div>
            <label className="kayo-label">COGS Valuation Method</label>
            <select value={bizForm.cogsMethod} onChange={(e) => setBizForm({ ...bizForm, cogsMethod: e.target.value })} className="kayo-input">
              <option value="weighted_average">Weighted Average Cost</option>
              <option value="fifo">FIFO (First-In, First-Out)</option>
            </select>
          </div>
          <div>
            <label className="kayo-label">Supplier Due Reminder (days before)</label>
            <input type="number" min="0" max="60" value={bizForm.supplierReminderDays} onChange={(e) => setBizForm({ ...bizForm, supplierReminderDays: Number(e.target.value) })} className="kayo-input" />
          </div>
        </div>

        <button type="submit" className="kayo-btn-primary">Save System & Business-Day Settings</button>
      </form>

      {/* 3. Change Admin Password */}
      <form onSubmit={changePassword} className="kayo-card p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <Lock className="w-5 h-5 text-kayo-blue" />
          <h2 className="font-bold">{t('settings.changePassword')}</h2>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          <div><label className="kayo-label">Current Password</label><input type="password" required value={pwForm.oldPassword} onChange={(e) => setPwForm({ ...pwForm, oldPassword: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">New Password</label><input type="password" minLength={6} required value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="kayo-input" /></div>
          <div><label className="kayo-label">Confirm New Password</label><input type="password" minLength={6} required value={pwForm.confirmPassword} onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })} className="kayo-input" /></div>
        </div>
        <button type="submit" className="kayo-btn-primary">Update Password</button>
      </form>

      {/* 4. Change Linked Google Account */}
      <div className="kayo-card p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
          <Link2 className="w-5 h-5 text-kayo-blue" />
          <h2 className="font-bold">{t('settings.googleAccount')}</h2>
        </div>
        <p className="text-xs text-slate-500">
          Current linked Google account:{' '}
          <strong className="text-slate-900 dark:text-white">{adminInfo.googleEmail || 'None linked'}</strong>
        </p>
        {!googleConfigured ? (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-xs">
            Set <code>GOOGLE_CLIENT_ID</code> in <code>backend/.env</code> and <code>VITE_GOOGLE_CLIENT_ID</code> in <code>frontend/.env</code> to enable Google OAuth linking & sign-in.
          </div>
        ) : (
          <form onSubmit={linkGoogle} className="space-y-3">
            <input value={googleToken} onChange={(e) => setGoogleToken(e.target.value)} required placeholder="Paste Google OAuth ID Token" className="kayo-input text-xs font-mono" />
            <div className="flex gap-2">
              <button type="submit" className="kayo-btn-primary text-xs">Link / Switch Google Account</button>
              {adminInfo.googleLinked && (
                <button type="button" onClick={unlinkGoogle} className="kayo-btn-danger text-xs">Unlink Account</button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* 2FA & Backup */}
      <div className="grid sm:grid-cols-2 gap-5">
        <div className="kayo-card p-6 space-y-3">
          <div className="flex items-center gap-2 font-bold"><Shield className="w-5 h-5 text-kayo-blue" /> Two-Factor Auth (2FA)</div>
          <p className="text-xs text-slate-500">Status: <strong>{adminInfo.twoFactorEnabled ? 'Enabled' : 'Disabled'}</strong></p>
          {!adminInfo.twoFactorEnabled && !twoFA.qrDataUrl && (
            <button onClick={start2FA} className="kayo-btn-secondary text-xs">Setup Authenticator 2FA</button>
          )}
          {twoFA.qrDataUrl && (
            <div className="space-y-3">
              <img src={twoFA.qrDataUrl} alt="2FA QR Code" className="w-36 h-36 rounded-xl border" />
              <input value={twoFA.code} onChange={(e) => setTwoFA({ ...twoFA, code: e.target.value })} placeholder="6-digit code" className="kayo-input" />
              <button onClick={enable2FA} className="kayo-btn-primary text-xs">Confirm & Enable 2FA</button>
            </div>
          )}
        </div>

        <div className="kayo-card p-6 space-y-3">
          <div className="flex items-center gap-2 font-bold"><Download className="w-5 h-5 text-kayo-blue" /> Cloud Database Backup</div>
          <p className="text-xs text-slate-500">Download a complete JSON snapshot of all business collections for disaster recovery.</p>
          <button onClick={exportBackup} className="kayo-btn-secondary text-xs">Download Full Backup (.json)</button>
        </div>
      </div>
    </div>
  );
}
