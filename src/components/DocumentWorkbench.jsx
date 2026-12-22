import { useRef, useState } from 'react';
import { Download, FileText, FolderOpen, Upload, X } from 'lucide-react';
import { analyzeLocalDocument } from '../utils/localDocumentAnalysis';

function downloadText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name.replace(/\.[^.]+$/, '')}-plain-language.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadAll(entries) {
  const { zipSync, strToU8 } = await import('fflate');
  const files = {};
  entries.forEach((entry, index) => {
    if (!entry.result) return;
    const path = entry.path.split('/').filter(part => part && part !== '.' && part !== '..')
      .map(part => part.replace(/[\\:*?"<>|]/g, '_')).join('/');
    const name = `${index + 1}-${path.replace(/\.[^.\/]+$/, '')}-plain-language.txt`;
    files[name] = strToU8(entry.result.plainText);
  });
  const url = URL.createObjectURL(new Blob([zipSync(files)], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plain-language-documents.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DocumentWorkbench() {
  const filesInput = useRef(null);
  const folderInput = useRef(null);
  const [entries, setEntries] = useState([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(0);
  const [view, setView] = useState('summary');

  async function processFiles(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    const next = files.map(file => ({ name: file.name, path: file.webkitRelativePath || file.name }));
    setEntries(next);
    setSelected(0);
    setView('summary');
    setBusy(true);
    try {
      for (let index = 0; index < files.length; index++) {
        let entry;
        try { entry = { result: await analyzeLocalDocument(files[index]) }; }
        catch (error) { entry = { error: error.message || 'Unable to read this file.' }; }
        setEntries(current => current.map((item, i) => i === index ? { ...item, ...entry } : item));
      }
    } finally { setBusy(false); }
  }

  const current = entries[selected];
  return <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:bg-slate-800 sm:p-6">
    <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">Analyze files or folders</h2>
    <p className="mt-1 text-sm text-slate-500">Choose documents to summarize and create a plain-language text version. Processing happens in this browser.</p>
    <input ref={filesInput} type="file" multiple hidden onChange={processFiles} />
    <input ref={folderInput} type="file" multiple webkitdirectory="" hidden onChange={processFiles} />
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" className="btn-primary" disabled={busy} onClick={() => filesInput.current?.click()}><Upload size={16} /> Choose files</button>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => folderInput.current?.click()}><FolderOpen size={16} /> Choose folder</button>
      {entries.some(entry => entry.result) && <button type="button" className="btn-secondary" disabled={busy} onClick={() => downloadAll(entries)}><Download size={16} /> Download all plain-language texts</button>}
      {entries.length > 0 && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setEntries([])}><X size={16} /> Clear</button>}
    </div>
    <p className="mt-3 text-xs text-slate-500">Text, PDF, DOCX, PPTX and XLSX up to 50 MB each. Scans and images require OCR.</p>
    {entries.length > 0 && <div className="mt-5 grid gap-4 md:grid-cols-[minmax(150px,1fr)_minmax(0,2fr)]">
      <div className="max-h-64 overflow-auto rounded-xl border border-slate-200 p-2" aria-label="Selected files">
        {entries.map((entry, index) => <button type="button" key={`${entry.path}-${index}`} onClick={() => { setSelected(index); setView('summary'); }}
          className={`flex w-full items-center gap-2 rounded-lg p-2 text-left text-sm ${selected === index ? 'bg-blue-100 text-blue-800' : 'text-slate-600 dark:text-slate-300'}`}>
          <FileText size={15} className="shrink-0" /><span className="truncate">{entry.path}</span>
        </button>)}
      </div>
      <div className="min-w-0 rounded-xl border border-slate-200 p-4">
        <h3 className="break-words font-semibold text-slate-800 dark:text-slate-100">{current?.name}</h3>
        {current?.error ? <p className="mt-2 text-sm text-rose-600">{current.error}</p> : !current?.result ? <p className="mt-2 text-sm text-slate-500">Waiting for analysis…</p> : <>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{current.result.analysis.estimate} · {current.result.analysis.wordCount} words</p>
          {current.result.analysis.signals.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm text-slate-600 dark:text-slate-300">{current.result.analysis.signals.map(signal => <li key={signal}>{signal}</li>)}</ul>}
          <p className="mt-2 text-xs text-slate-500">Style indicators cannot determine who wrote the text.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={view === 'summary' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('summary')}>Summary</button>
            <button type="button" className={view === 'plain' ? 'btn-primary' : 'btn-secondary'} onClick={() => setView('plain')}>Humanize text</button>
          </div>
          <p className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-sm leading-6 text-slate-700 dark:text-slate-200">{view === 'summary' ? current.result.summary : current.result.plainText}</p>
          {view === 'plain' && <><p className="mt-2 text-xs text-slate-500">Uses simple wording substitutions. Review the result for meaning and grammar.</p>
            <button type="button" className="btn-secondary mt-3" onClick={() => downloadText(current.name, current.result.plainText)}><Download size={16} /> Download text</button></>}
        </>}
      </div>
    </div>}
  </section>;
}
