import React, { useState } from 'react';
import { User, Lock } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useSystem } from '../../context/SystemContext';

export default function AccountPage() {
  const { user } = useAuth();
  const { lang, setLang, calendarPref, setCalendarPref } = useLanguage();
  const { toast } = useSystem();
  const [pw, setPw] = useState({ oldPassword: '', newPassword: '', confirm: '' });

  const handlePassword = async (e) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirm) return toast('Passwords do not match.', 'error');
    try {
      const { data } = await api.post('/auth/change-password', { oldPassword: pw.oldPassword, newPassword: pw.newPassword });
      if (data.accessToken) localStorage.setItem('kayo_access_token', data.accessToken);
      if (data.refreshToken) localStorage.setItem('kayo_refresh_token', data.refreshToken);
      toast('Password updated.', 'success');
      setPw({ oldPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-extrabold flex items-center gap-2"><User className="w-6 h-6 text-kayo-blue" /> My Account</h1>
      <div className="kayo-card p-6 space-y-2 text-sm">
        <p><span className="text-slate-500">Full Name:</span> <strong>{user?.fullName}</strong></p>
        <p><span className="text-slate-500">Role:</span> <strong className="uppercase">{user?.role?.replace('_', ' ')}</strong></p>
        <p><span className="text-slate-500">Login ID:</span> <strong className="font-mono">{user?.email || `@${user?.username}`}</strong></p>
      </div>

      <div className="kayo-card p-6 grid sm:grid-cols-2 gap-4">
        <div>
          <label className="kayo-label">Language</label>
          <select value={lang} onChange={(e) => setLang(e.target.value)} className="kayo-input">
            <option value="am">አማርኛ (Amharic)</option>
            <option value="en">English</option>
            <option value="ar">العربية (Arabic RTL)</option>
          </select>
        </div>
        <div>
          <label className="kayo-label">Calendar</label>
          <select value={calendarPref} onChange={(e) => setCalendarPref(e.target.value)} className="kayo-input">
            <option value="auto">Auto</option>
            <option value="ethiopian">Ethiopian</option>
            <option value="gregorian">Gregorian</option>
          </select>
        </div>
      </div>

      <form onSubmit={handlePassword} className="kayo-card p-6 space-y-4">
        <h2 className="font-bold flex items-center gap-2"><Lock className="w-4 h-4 text-kayo-blue" /> Change Password</h2>
        <input type="password" required value={pw.oldPassword} onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })} placeholder="Current password" className="kayo-input" />
        <input type="password" minLength={6} required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} placeholder="New password" className="kayo-input" />
        <input type="password" minLength={6} required value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} placeholder="Confirm new password" className="kayo-input" />
        <button className="kayo-btn-primary">Update Password</button>
      </form>
    </div>
  );
}
