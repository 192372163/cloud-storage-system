import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Check, Palette, Pause, Play, X } from 'lucide-react';
import { drawScene, scenes } from '../utils/scenes';
import './backgrounds.css';

const BackgroundContext = createContext(null);
const storageKey = 'cloudspace-background-v1';

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (Number.isInteger(saved?.index) && scenes[saved.index]) {
      return { index: saved.index, paused: Boolean(saved.paused), off: Boolean(saved.off) };
    }
  } catch { /* Browser storage may be unavailable. */ }
  return { index: 0, paused: false, off: false };
}

function Scene({ index, preview = false, paused = false }) {
  const ref = useRef(null);
  const time = useRef(2);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    let last;
    function render(now) {
      if (now - last >= 50) {
        time.current += Math.min(now - last, 100) / 1000;
        last = now;
        drawScene(ctx, index, time.current);
      }
      frame = requestAnimationFrame(render);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      if (!preview) {
        const scale = Math.min(1, 1600 / Math.max(innerWidth, innerHeight));
        canvas.width = Math.round(innerWidth * scale);
        canvas.height = Math.round(innerHeight * scale);
      }
      drawScene(ctx, index, time.current);
      if (!preview && !paused && !motion.matches) {
        last = performance.now();
        frame = requestAnimationFrame(render);
      }
    }
    refresh();
    if (preview) return undefined;
    window.addEventListener('resize', refresh);
    document.addEventListener('visibilitychange', refresh);
    motion.addEventListener('change', refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', refresh);
      document.removeEventListener('visibilitychange', refresh);
      motion.removeEventListener('change', refresh);
    };
  }, [index, paused, preview]);
  return <canvas ref={ref} width="240" height="136" className={preview ? 'scene-thumb' : 'scene-wall'} aria-hidden="true" />;
}

export function BackgroundButton({ compact = false }) {
  const open = useContext(BackgroundContext);
  return <button type="button" className={compact ? 'icon-button' : 'scene-trigger'} aria-label="Live backgrounds" title="Live backgrounds" aria-haspopup="dialog" onClick={open}>
    <Palette size={18} />{!compact && 'Live backgrounds'}
  </button>;
}

export default function Backgrounds({ children }) {
  const [prefs, setPrefs] = useState(readPreferences);
  const [open, setOpen] = useState(false);
  const dialog = useRef(null);
  useEffect(() => {
    if (open) dialog.current.showModal();
  }, [open]);
  useEffect(() => {
    const sync = event => {
      if (event.key === storageKey) setPrefs(readPreferences());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function update(changes) {
    const next = { ...prefs, ...changes };
    setPrefs(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Keep in memory. */ }
  }
  return <BackgroundContext.Provider value={() => setOpen(true)}>
    {!prefs.off && <Scene index={prefs.index} paused={prefs.paused} />}
    {children}
    {open && <dialog className="scene-picker" ref={dialog} aria-labelledby="scene-heading" onClose={() => setOpen(false)}
      onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      <div className="scene-inner">
        <header><h2 id="scene-heading">Live backgrounds</h2>
          <button type="button" className="icon-button" aria-label="Close backgrounds" onClick={() => dialog.current.close()}><X size={18} /></button>
        </header>
        <p>Choose a background for all of CloudSpace on this browser.</p>
        <div className="scene-options">
          {scenes.map(([name], index) => {
            const selected = !prefs.off && prefs.index === index;
            return <button type="button" key={name} aria-pressed={selected} onClick={() => update({ index, off: false })}>
              <Scene index={index} preview />
              {selected && <span><Check size={14} strokeWidth={3} /></span>}
              {name}
            </button>;
          })}
        </div>
        <footer>
          <button type="button" aria-pressed={prefs.off} onClick={() => update({ off: !prefs.off })}>{prefs.off ? 'Show background' : 'No background'}</button>
          <button type="button" className="scene-motion" disabled={prefs.off} onClick={() => update({ paused: !prefs.paused })}>
            {prefs.paused ? <><Play size={14}/> Resume</> : <><Pause size={14}/> Pause</>}
          </button>
          <span className="scene-reduced">Reduced motion</span>
          <button type="button" className="btn-primary" onClick={() => dialog.current.close()}>Done</button>
        </footer>
      </div>
    </dialog>}
  </BackgroundContext.Provider>;
}
