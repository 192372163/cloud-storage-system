import { useEffect, useRef, useState } from 'react';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

export default function useDriveVoice(userId, handle, onError) {
  const key = 'cloudspace-voice:' + userId;
  const [enabled, setEnabled] = useState(() => {
    try { return Boolean(Recognition && userId && localStorage.getItem(key) === 'on'); }
    catch { return false; }
  });
  const [listening, setListening] = useState(false);
  const cancel = useRef(null);
  const mic = useRef(null);

  function toggle(value) {
    if (!value) cancel.current?.();
    setEnabled(value);
    try { localStorage.setItem(key, value ? 'on' : 'off'); } catch { /* Session only. */ }
  }

  useEffect(() => {
    if (!enabled || !Recognition) return undefined;
    let alive = true;
    let timer;
    let fastEnds = 0;
    function suspend() {
      clearTimeout(timer);
      const session = mic.current;
      mic.current = null;
      session?.abort();
      setListening(false);
    }
    function disable() {
      alive = false;
      suspend();
    }
    cancel.current = disable;
    function fail(message) {
      toggle(false);
      onError(message);
    }
    function begin() {
      clearTimeout(timer);
      if (!alive || document.hidden || mic.current) return;
      const started = Date.now();
      try {
        const session = new Recognition();
        session.lang = 'en-IN';
        session.continuous = true;
        session.interimResults = false;
        mic.current = session;
        session.onstart = () => {
          if (session === mic.current) setListening(true);
        };
        session.onresult = event => {
          if (window.speechSynthesis?.speaking) return;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (session !== mic.current || document.hidden) return;
            if (event.results[i].isFinal) handle.current(event.results[i][0].transcript);
          }
        };
        session.onerror = event => {
          if (session !== mic.current || event.error === 'no-speech') return;
          fail(['not-allowed', 'service-not-allowed'].includes(event.error)
            ? 'Allow microphone access in the browser, then unmute Hey Drive.'
            : 'Voice input stopped. Check your microphone and connection, then unmute to retry.');
        };
        session.onend = () => {
          if (session !== mic.current) return;
          mic.current = null;
          setListening(false);
          fastEnds = Date.now() - started < 1500 ? fastEnds + 1 : 0;
          if (fastEnds >= 4) return fail('Voice input keeps stopping. Unmute to retry or type a command.');
          if (alive && !document.hidden) timer = setTimeout(begin, 400 + fastEnds * 350);
        };
        session.start();
      } catch {
        fail('Voice input could not start. Unmute to retry or type below.');
      }
    }
    function visibility() {
      if (document.hidden) suspend();
      else begin();
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', visibility);
    // Ignore a discarded Strict Mode mount before requesting the microphone.
    queueMicrotask(begin);
    return () => {
      disable();
      cancel.current = null;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', visibility);
    };
  }, [enabled, key]);

  return { enabled, listening, toggle, mic, supported: Boolean(Recognition) };
}
