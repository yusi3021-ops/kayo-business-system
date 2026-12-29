import React, { useState, useEffect, useCallback } from 'react';
import { ShieldCheck, Download } from 'lucide-react';
import api, { getApiError } from '../../api/client';
import { useSystem } from '../../context/SystemContext';
import { useLanguage } from '../../context/LanguageContext';
import { LoadingSpinner } from '../../components/CommonUI';

export default function SecurityAuditPage() {
  const { toast } = useSystem();
  const { formatDateTime } = useLanguage();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/audit-logs');
      setLogs(data.logs || []);
    } catch (err) {
      toast(getApiError(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const downloadBackup = async () => {
    try {
      const res = await api.get('/settings/backup/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `kayo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast('Full JSON backup downloaded.', 'success');
    } catch (err) {
      toast(getApiError(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2"><ShieldCheck className="w-6 h-6 text-kayo-blue" /> Permissions & Security Audit Log</h1>
          <p className="text-xs text-slate-500">Immutable record of logins, sales, stock adjustments, settings, and permission changes.</p>
        </div>
        <button onClick={downloadBackup} className="kayo-btn-primary text-xs">
          <Download className="w-4 h-4" /> Export Cloud Backup
        </button>
      </div>

      {loading ? <LoadingSpinner /> : (
        <div className="kayo-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 uppercase text-slate-500">
              <tr>
                <th className="text-start px-4 py-3">Timestamp</th>
                <th className="text-start px-4 py-3">User</th>
                <th className="text-start px-4 py-3">Action</th>
                <th className="text-start px-4 py-3">Entity</th>
                <th className="text-start px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l._id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{formatDateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5 font-semibold">{l.userName} <span className="text-slate-400">({l.userRole})</span></td>
                  <td className="px-4 py-2.5"><span className="kayo-badge bg-blue-50 text-kayo-blue dark:bg-blue-950 dark:text-blue-300 font-mono">{l.action}</span></td>
                  <td className="px-4 py-2.5">{l.entity}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-xs truncate">{JSON.stringify(l.details || {})}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
