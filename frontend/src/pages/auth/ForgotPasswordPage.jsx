import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';

export default function ForgotPasswordPage() {
  const { toast } = useSystem();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devToken, setDevToken] = useState('');
  const [error, setError] = useState('');

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const { data } = await api.post('/auth/password-reset/request', { email });
      if (data.devResetToken) setDevToken(data.devResetToken);
      toast(data.message, 'info');
      setStep(2);
    } catch (err) {
      setError(getApiError(err));
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/password-reset/confirm', { email, token, newPassword });
      toast('Password reset successfully!', 'success');
      navigate('/login');
    } catch (err) {
      setError(getApiError(err));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-kayo-ink to-kayo-blue p-4">
      <div className="kayo-card w-full max-w-md p-8">
        <h1 className="text-xl font-extrabold mb-2">Admin Password Recovery</h1>
        {error && <div className="mb-3 p-3 rounded-xl bg-rose-50 text-rose-700 text-xs">{error}</div>}
        {step === 1 ? (
          <form onSubmit={handleRequest} className="space-y-4">
            <p className="text-xs text-slate-500">Enter your Admin email to generate a recovery token.</p>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="kayo-input" placeholder="admin@email.com" />
            <button className="kayo-btn-primary w-full">Request Reset Token</button>
          </form>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            {devToken && (
              <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-mono break-all">
                DEV Token (no SMTP configured): {devToken}
              </div>
            )}
            <input required value={token} onChange={(e) => setToken(e.target.value)} className="kayo-input" placeholder="Reset token" />
            <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="kayo-input" placeholder="New password (8+ chars)" />
            <button className="kayo-btn-primary w-full">Reset Password</button>
          </form>
        )}
        <div className="mt-4 text-center">
          <Link to="/login" className="text-xs text-kayo-blue font-semibold hover:underline">Back to Login</Link>
        </div>
      </div>
    </div>
  );
}
