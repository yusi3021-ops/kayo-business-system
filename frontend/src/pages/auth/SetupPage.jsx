import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, KeyRound } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';

export default function SetupPage() {
  const navigate = useNavigate();
  const { toast } = useSystem();
  const [form, setForm] = useState({
    setupToken: '',
    systemName: 'Kayo Business System',
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    defaultLanguage: 'am',
    businessDayStart: '18:00',
    businessDayEnd: '18:00',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      return setError('Passwords do not match.');
    }
    setSubmitting(true);
    try {
      await api.post('/setup/initialize', form);
      toast('Kayo Business System initialized! Please sign in.', 'success');
      navigate('/login');
    } catch (err) {
      setError(getApiError(err, 'Setup failed. Check SETUP_TOKEN and MongoDB Atlas connection.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-kayo-ink via-slate-900 to-kayo-blue p-4">
      <div className="kayo-card w-full max-w-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-kayo-blue text-white flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Initial Secure Setup</h1>
            <p className="text-xs text-slate-500">Create your first Owner (Admin) account. No default passwords exist.</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900">
            <label className="kayo-label flex items-center gap-1.5 text-kayo-blue dark:text-blue-300">
              <KeyRound className="w-3.5 h-3.5" />
              SETUP_TOKEN (from backend/.env)
            </label>
            <input
              type="password"
              required
              value={form.setupToken}
              onChange={(e) => setForm({ ...form, setupToken: e.target.value })}
              className="kayo-input"
              placeholder="Paste SETUP_TOKEN from backend/.env"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">System Name</label>
              <input
                required
                value={form.systemName}
                onChange={(e) => setForm({ ...form, systemName: e.target.value })}
                className="kayo-input"
              />
            </div>
            <div>
              <label className="kayo-label">Default Language</label>
              <select
                value={form.defaultLanguage}
                onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
                className="kayo-input"
              >
                <option value="am">አማርኛ (Amharic - Default)</option>
                <option value="en">English</option>
                <option value="ar">العربية (Arabic RTL)</option>
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Owner Full Name</label>
              <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="kayo-input" placeholder="+251..." />
            </div>
          </div>

          <div>
            <label className="kayo-label">Admin Email (used to log in)</label>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="kayo-input" />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Password (8+ chars)</label>
              <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Confirm Password</label>
              <input type="password" required minLength={8} value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} className="kayo-input" />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="kayo-label">Business-Day Start (Addis Ababa)</label>
              <input type="time" value={form.businessDayStart} onChange={(e) => setForm({ ...form, businessDayStart: e.target.value })} className="kayo-input" />
            </div>
            <div>
              <label className="kayo-label">Business-Day End (Addis Ababa)</label>
              <input type="time" value={form.businessDayEnd} onChange={(e) => setForm({ ...form, businessDayEnd: e.target.value })} className="kayo-input" />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="kayo-btn-primary w-full py-3">
            {submitting ? 'Initializing...' : 'Initialize Kayo Business System'}
          </button>
          <div className="text-center">
            <Link to="/login" className="text-xs font-semibold text-kayo-blue hover:underline">
              Already initialized? Back to Sign In
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
