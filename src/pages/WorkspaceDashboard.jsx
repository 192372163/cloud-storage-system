import { useQuery } from '@tanstack/react-query';
import { Activity, Download, File, Folder, HardDrive, RefreshCw, Upload } from 'lucide-react';
import { api, getErrorMessage } from '../api/client';
import { getFolderContents } from '../api/folders';
import { useActivity, useProfile } from '../hooks/useDrive';
import { formatBytes, formatDate } from '../utils/format';

async function getWorkspaceInventory() {
  const folders = [];
  const files = [];
  const queue = [undefined];
  const visited = new Set();
  while (queue.length) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    const contents = await getFolderContents(id);
    files.push(...(contents.files || []));
    for (const folder of contents.folders || []) {
      folders.push(folder);
      queue.push(folder.id);
    }
  }
  return { files, folders };
}

async function getServiceStatus() {
  const base = new URL(api.defaults.baseURL, window.location.origin);
  const url = new URL(base.pathname.replace(/\/api\/v1\/?$/, '') + '/health', base.origin);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Service returned HTTP ${response.status}`);
  return response.json();
}

function monthKey(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function exportReport(rows) {
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cloudspace-workspace-report.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function WorkspaceDashboard() {
  const profile = useProfile();
  const inventory = useQuery({ queryKey: ['drive', 'workspace-inventory'], queryFn: getWorkspaceInventory });
  const activity = useActivity();
  const health = useQuery({ queryKey: ['service-health'], queryFn: getServiceStatus, retry: false });
  const files = inventory.data?.files || [];
  const folders = inventory.data?.folders || [];
  const used = profile.data?.storageUsed;
  const limit = profile.data?.storageLimit;
  const percent = limit > 0 ? Math.min(100, Math.round(used / limit * 100)) : 0;
  const months = new Map();
  files.forEach(file => {
    const key = monthKey(file.createdAt);
    if (key) months.set(key, (months.get(key) || 0) + 1);
  });
  const trend = Array.from(months).sort(([a], [b]) => a.localeCompare(b)).slice(-12);
  const max = Math.max(1, ...trend.map(([, count]) => count));
  const refresh = () => Promise.all([profile.refetch(), inventory.refetch(), activity.refetch(), health.refetch()]);
  const report = () => exportReport([
    ['Metric', 'Value'], ['Storage used (bytes)', used ?? 'Unavailable'], ['Storage limit (bytes)', limit ?? 'Unavailable'],
    ['Files', files.length], ['Folders', folders.length], [], ['Month', 'Current files created'], ...trend
  ]);
  const cards = [
    { label: 'Files', value: inventory.isSuccess ? files.length : '—', icon: File },
    { label: 'Folders', value: inventory.isSuccess ? folders.length : '—', icon: Folder },
    { label: 'Storage used', value: used == null ? '—' : formatBytes(used), icon: HardDrive },
    { label: 'Recent activity', value: activity.isSuccess ? (activity.data || []).length : '—', icon: Activity }
  ];

  return <div className="space-y-5">
    <div className="page-heading">
      <div><h1>Workspace dashboard</h1><p>Read-only reports for your signed-in workspace.</p></div>
      <div className="page-actions">
        <button className="btn-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>
        <button className="btn-primary" disabled={!inventory.isSuccess || !profile.isSuccess} onClick={report}><Download size={16} /> Export report</button>
      </div>
    </div>
    {[profile, inventory, activity].filter(query => query.error).map((query, index) => <p key={index} role="alert" className="text-sm text-rose-600">{getErrorMessage(query.error)}</p>)}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ label, value, icon: Icon }) =>
      <section key={label} className="rounded-2xl border border-slate-200 bg-white p-5 dark:bg-slate-800">
        <div className="flex items-center gap-2 text-sm text-slate-500"><Icon size={18} /> {label}</div>
        <p className="mt-3 text-2xl font-bold text-slate-800 dark:text-slate-100">{value}</p>
      </section>)}
    </div>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:bg-slate-800">
      <h2 className="font-semibold">Storage and quota</h2>
      <p className="mt-2 text-sm text-slate-500">{used == null || limit == null ? 'Loading storage information…' : `${formatBytes(used)} of ${formatBytes(limit)} · ${percent}%`}</p>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-brand-600" style={{ width: `${percent}%` }} /></div>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:bg-slate-800">
      <h2 className="font-semibold">Files by creation month</h2>
      <p className="mt-1 text-xs text-slate-500">Based on files currently in your workspace.</p>
      {trend.length ? <div className="mt-4 space-y-3">{trend.map(([month, count]) => <div key={month} className="flex items-center gap-3 text-sm">
        <span className="w-16 shrink-0">{month}</span><div className="h-3 flex-1 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${count / max * 100}%` }} /></div><span>{count}</span>
      </div>)}</div> : <p className="mt-4 text-sm text-slate-500">No dated files available.</p>}
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:bg-slate-800">
      <h2 className="font-semibold">Service status</h2>
      <p className="mt-2 text-sm text-slate-500">{health.isLoading ? 'Checking service…' : health.isError ? 'Health endpoint unavailable' : health.data?.success ? 'API reports healthy' : 'Health status unknown'}</p>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:bg-slate-800">
      <h2 className="font-semibold">Recent activity</h2>
      {(activity.data || []).map(entry => <div key={entry.id} className="mt-3 flex items-center gap-2 text-sm">
        {entry.action === 'upload' ? <Upload size={15} /> : <Activity size={15} />}
        <span className="min-w-0 flex-1 truncate">{entry.fileName} · {entry.action}</span><span className="text-xs text-slate-500">{formatDate(entry.createdAt)}</span>
      </div>)}
      {activity.isSuccess && !activity.data?.length && <p className="mt-2 text-sm text-slate-500">No recent activity.</p>}
    </section>
  </div>;
}
