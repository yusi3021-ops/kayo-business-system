import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { ShieldCheck, User, Mail, Lock, Globe, Sun, Moon, ArrowRight } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useTheme } from '../../context/ThemeContext';
import { useSystem } from '../../context/SystemContext';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const { lang, setLang } = useLanguage();
  const { dark, toggleTheme } = useTheme();
  const { toast } = useSystem();

  const [loginType, setLoginType] = useState('admin'); // 'admin' | 'staff'
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [systemInfo, setSystemInfo] = useState({ initialized: true, systemName: 'Kayo Business System', googleConfigured: false });

  // 2FA challenge state
  const [twoFactorToken, setTwoFactorToken] = useState(null);
  const [otpCode, setOtpCode] = useState('');

  useEffect(() => {
    api.get('/setup/status')
      .then(({ data }) => {
        setSystemInfo({
          initialized: data.initialized,
          systemName: data.business?.systemName || 'Kayo Business System',
          googleConfigured: Boolean(data.googleConfigured),
        });
        if (!data.initialized) navigate('/setup');
      })
      .catch(() => {
        // Backend may still be connecting to Atlas
      });
  }, [navigate]);

  const routeByRole = (role) => {
    if (role === 'ADMIN') navigate('/admin');
    else if (role === 'STOCK_MANAGER') navigate('/stock');
    else navigate('/cashier');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload =
        loginType === 'admin'
          ? { loginType: 'admin', email, password }
          : { loginType: 'staff', username, password };
      const { data } = await api.post('/auth/login', payload);
      if (data.requiresTwoFactor) {
        setTwoFactorToken(data.twoFactorToken);
        toast(data.message, 'info');
        return;
      }
      setSession(data);
      toast(`Welcome back, ${data.user.fullName}!`, 'success');
      routeByRole(data.user.role);
    } catch (err) {
      setError(getApiError(err, 'Invalid credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handle2FA = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/2fa/verify', { twoFactorToken, code: otpCode });
      setSession(data);
      routeByRole(data.user.role);
    } catch (err) {
      setError(getApiError(err, 'Invalid authenticator code.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-br from-kayo-ink via-slate-900 to-kayo-blue p-4 sm:p-6">
      {/* Top right controls */}
      <div className="fixed top-4 end-4 flex items-center gap-2 z-20">
        <div className="flex items-center gap-1 bg-white/10 backdrop-blur rounded-xl px-2.5 py-1.5 text-white">
          <Globe className="w-3.5 h-3.5" />
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="bg-transparent text-xs font-semibold focus:outline-none cursor-pointer"
          >
            <option value="am" className="text-slate-900">አማርኛ</option>
            <option value="en" className="text-slate-900">English</option>
            <option value="ar" className="text-slate-900">العربية</option>
          </select>
        </div>
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur transition-colors"
        >
          {dark ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="m-auto w-full max-w-5xl grid lg:grid-cols-2 rounded-3xl overflow-hidden shadow-2xl bg-white dark:bg-slate-900">
        {/* Brand Panel */}
        <div className="hidden lg:flex flex-col justify-between p-10 bg-gradient-to-br from-kayo-blue via-blue-900 to-kayo-ink text-white relative overflow-hidden">
          <div className="absolute -bottom-24 -end-24 w-72 h-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div>
            <div className="flex items-center gap-3 mb-10">
              <div className="w-12 h-12 rounded-2xl bg-white text-kayo-blue flex items-center justify-center font-black text-2xl shadow-lg">
                K
              </div>
              <div>
                <h1 className="font-extrabold text-xl tracking-tight">{systemInfo.systemName}</h1>
                <p className="text-xs text-blue-200 uppercase tracking-widest">POS · Inventory · Finance</p>
              </div>
            </div>
            <h2 className="text-3xl font-extrabold leading-tight mb-4">
              {t('app.tagline')}
            </h2>
            <p className="text-sm text-blue-100/90 leading-relaxed">
              One business. One system. Complete control. Accurate ETB accounting, dynamic cashier commissions,
              supplier payables, flexible Addis Ababa business-day closing, and multi-language calendars.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 text-xs pt-8 border-t border-white/15">
            <div>
              <p className="font-bold text-white">MongoDB Atlas</p>
              <p className="text-blue-200">Cloud Database</p>
            </div>
            <div>
              <p className="font-bold text-white">ETB Only</p>
              <p className="text-blue-200">Zero Tax / VAT</p>
            </div>
            <div>
              <p className="font-bold text-white">AM / EN / AR</p>
              <p className="text-blue-200">RTL + Ethiopian</p>
            </div>
          </div>
        </div>

        {/* Form Panel */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-7 sm:p-10 flex flex-col justify-center"
        >
          <div className="lg:hidden flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-kayo-blue text-white flex items-center justify-center font-black text-lg">
              K
            </div>
            <h1 className="font-extrabold text-lg text-slate-900 dark:text-white">{systemInfo.systemName}</h1>
          </div>

          {!twoFactorToken ? (
            <>
              <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white mb-1">{t('auth.signIn')}</h2>
              <p className="text-xs text-slate-500 mb-6">{t('app.tagline')}</p>

              {/* Admin vs Staff switcher */}
              <div className="grid grid-cols-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => { setLoginType('admin'); setError(''); }}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                    loginType === 'admin'
                      ? 'bg-kayo-blue text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  {t('auth.adminLogin')}
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginType('staff'); setError(''); }}
                  className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                    loginType === 'staff'
                      ? 'bg-kayo-blue text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <User className="w-4 h-4" />
                  {t('auth.staffLogin')}
                </button>
              </div>

              {error && (
                <div className="mb-4 px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {loginType === 'admin' ? (
                  <div>
                    <label className="kayo-label">{t('auth.email')}</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="owner@yourbusiness.com"
                        className="kayo-input ps-10"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="kayo-label">{t('auth.username')}</label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="cashier1"
                        className="kayo-input ps-10"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="kayo-label">{t('auth.password')}</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute start-3.5 top-3" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="kayo-input ps-10"
                    />
                  </div>
                </div>

                {loginType === 'admin' && (
                  <div className="flex justify-end">
                    <Link to="/forgot-password" className="text-xs font-semibold text-kayo-blue dark:text-blue-400 hover:underline">
                      {t('auth.forgotPassword')}
                    </Link>
                  </div>
                )}

                <button type="submit" disabled={submitting} className="kayo-btn-primary w-full py-3">
                  <span>{submitting ? t('common.loading') : t('auth.signIn')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {loginType === 'admin' && systemInfo.googleConfigured && (
                <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800 text-center">
                  <p className="text-xs text-slate-500 mb-2">Google OAuth is enabled for linked Admin accounts.</p>
                  <Link to="/admin/settings" className="text-xs font-semibold text-kayo-blue hover:underline">
                    Manage Google Account in Settings after login
                  </Link>
                </div>
              )}

              <div className="mt-6 text-center">
                <Link to="/setup" className="text-[11px] text-slate-400 hover:text-kayo-blue transition-colors">
                  First-time installation? Open initial Admin setup →
                </Link>
              </div>
            </>
          ) : (
            <form onSubmit={handle2FA} className="space-y-4">
              <h2 className="text-xl font-extrabold">{t('auth.twoFactor')}</h2>
              <p className="text-xs text-slate-500">Enter the 6-digit verification code from your authenticator app.</p>
              {error && <div className="text-xs text-rose-600 bg-rose-50 p-3 rounded-xl">{error}</div>}
              <input
                type="text"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="kayo-input text-center text-2xl font-mono tracking-[0.5em]"
              />
              <button type="submit" disabled={submitting} className="kayo-btn-primary w-full">
                Verify & Sign In
              </button>
              <button type="button" onClick={() => setTwoFactorToken(null)} className="kayo-btn-secondary w-full">
                Back to Login
              </button>
            </form>
          )}
        </motion.div>
      </div>
    </div>
  );
}
