import { useEffect, useState } from 'react';
import {
  Archive, AudioLines, File, FileImage, FileSpreadsheet, FileText, Film,
  Folder, Presentation, Star, X
} from 'lucide-react';
import { analyzeFile, downloadFile } from '../api/files';
import { formatBytes, fileKind } from '../utils/format';
import { getErrorMessage } from '../api/client';

const iconKinds = {
  image: [FileImage, 'text-violet-600 bg-violet-50'],
  video: [Film, 'text-fuchsia-600 bg-fuchsia-50'],
  audio: [AudioLines, 'text-amber-600 bg-amber-50'],
  pdf: [FileText, 'text-rose-600 bg-rose-50'],
  text: [FileText, 'text-sky-600 bg-sky-50'],
  sheet: [FileSpreadsheet, 'text-emerald-600 bg-emerald-50'],
  slides: [Presentation, 'text-orange-600 bg-orange-50'],
  document: [FileText, 'text-blue-600 bg-blue-50'],
  archive: [Archive, 'text-slate-600 bg-slate-100'],
  file: [File, 'text-slate-500 bg-slate-100']
};

export function FileIcon({ item, large = false }) {
  if (item.type === 'folder') {
    return <span className={`icon-tile folder-tile ${large ? 'icon-tile-lg' : ''}`}><Folder size={large ? 25 : 21} fill="currentColor" /></span>;
  }
  const [Icon, className] = iconKinds[fileKind(item.mimeType, item.name)] || iconKinds.file;
  return <span className={`icon-tile ${className} ${large ? 'icon-tile-lg' : ''}`}><Icon size={large ? 24 : 20} strokeWidth={1.8} /></span>;
}

export function Dialog({ open, onClose, title, description, children, wide = false, extraWide = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`dialog-panel ${extraWide ? 'max-w-6xl' : wide ? 'max-w-xl' : 'max-w-md'}`} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="dialog-title" className="text-lg font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 text-sm leading-6 text-slate-500">{description}</p>}
          </div>
          <button type="button" className="icon-button -mr-2 -mt-2" onClick={onClose} aria-label="Close dialog"><X size={18} /></button>
        </div>
        <div className="mt-5">{children}</div>
      </section>
    </div>
  );
}

export function Skeleton({ rows = 4 }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="animate-pulse rounded-2xl border border-slate-100 bg-white p-4">
          <div className="flex items-center gap-3"><div className="h-11 w-11 rounded-xl bg-slate-100" /><div className="flex-1"><div className="h-3 w-2/3 rounded bg-slate-100" /><div className="mt-2 h-2.5 w-1/3 rounded bg-slate-50" /></div></div>
          <div className="mt-5 h-2.5 w-full rounded bg-slate-50" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon = File, title, message, action }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><Icon size={24} /></span>
      <h3 className="mt-4 text-base font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-sm leading-6 text-slate-500">{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PreviewDialog({ item, publicUrl, onClose, onAnalyze }) {
  const [src, setSrc] = useState(publicUrl || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!publicUrl);
  const kind = fileKind(item?.mimeType, item?.name);

  useEffect(() => {
    let objectUrl;
    let active = true;
    setError('');
    if (publicUrl) {
      setSrc(publicUrl);
      setLoading(false);
    } else if (item) {
      setSrc('');
      setLoading(true);
      downloadFile(item.id)
        .then((blob) => {
          const nextUrl = URL.createObjectURL(blob);
          if (active) {
            objectUrl = nextUrl;
            setSrc(nextUrl);
          } else {
            URL.revokeObjectURL(nextUrl);
          }
        })
        .catch((cause) => active && setError(getErrorMessage(cause)))
        .finally(() => active && setLoading(false));
    }
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item, publicUrl]);

  const body = () => {
    if (loading) return <div className="preview-loading"><span className="spinner" />Preparing preview…</div>;
    if (error) return <div className="preview-loading text-rose-600">{error}</div>;
    if (kind === 'image') return <img src={src} alt={item.name} className="max-h-[78vh] max-w-full rounded-xl object-contain" />;
    if (kind === 'pdf') return <iframe title={item.name} src={src} className="h-[78vh] w-full rounded-xl bg-white" />;
    if (kind === 'video') return <video src={src} controls className="max-h-[78vh] max-w-full rounded-xl" />;
    if (kind === 'audio') return <audio src={src} controls className="w-full" />;
    if (kind === 'text') return <TextPreview src={src} />;
    return <div className="preview-loading text-center"><File size={32} className="mb-3 text-slate-400" /><span>Preview isn’t available for this file type.</span><a href={src} download={item.name} className="btn-primary mt-4">Download file</a></div>;
  };

  if (!item) return null;
  return (
    <Dialog open={Boolean(item)} onClose={onClose} title={item.name} description={`${formatBytes(item.size)} · Preview`} extraWide>
      {onAnalyze && (kind === 'pdf' || kind === 'text') && <div className="mb-3 flex justify-end">
        <button type="button" className="btn-secondary" onClick={onAnalyze}>Analyze document</button>
      </div>}
      {onAnalyze && (kind === 'pdf' || kind === 'text') && <PreviewAnalysis key={item.id} fileId={item.id} />}
      <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-xl bg-slate-50 p-3">{body()}</div>
    </Dialog>
  );
}

function PreviewAnalysis({ fileId }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    analyzeFile(fileId).then(value => active && setResult(value))
      .catch(cause => active && setError(getErrorMessage(cause)));
    return () => { active = false; };
  }, [fileId]);
  return <details className="mb-4 rounded-xl border border-slate-200 p-4" open>
    <summary className="cursor-pointer text-sm font-semibold text-slate-800">Document analysis</summary>
    {error ? <p className="mt-2 text-sm text-rose-600">{error}</p> : !result
      ? <p className="mt-2 text-sm text-slate-500">Analyzing document…</p>
      : <div className="mt-3 space-y-2 text-sm text-slate-700">
        <p><strong>Writing style</strong> · {result.analysis.estimate}</p>
        {result.analysis.signals.length > 0 && <ul className="list-disc pl-5">{result.analysis.signals.map(signal => <li key={signal}>{signal}</li>)}</ul>}
        <p className="text-xs text-slate-500">Writing style cannot reliably establish human or AI authorship.</p>
        <p className="font-semibold">Summary</p>
        <p className="whitespace-pre-line">{result.plainLanguageSummary || 'No readable text found.'}</p>
      </div>}
  </details>;
}

function TextPreview({ src }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    fetch(src).then((response) => {
      if (!response.ok) throw new Error('Unable to read this file.');
      return response.text();
    }).then((value) => active && setText(value)).catch((cause) => active && setError(cause.message));
    return () => { active = false; };
  }, [src]);
  return error ? <p className="text-sm text-rose-600">{error}</p> : <pre className="max-h-[65vh] w-full overflow-auto whitespace-pre-wrap break-words p-4 text-left font-mono text-xs leading-6 text-slate-700">{text || 'Loading text…'}</pre>;
}

export function StarMark({ active }) {
  return <Star size={15} className={active ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />;
}
