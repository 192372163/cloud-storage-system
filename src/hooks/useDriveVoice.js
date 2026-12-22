import { useEffect, useRef, useState } from 'react';

import { LocalSpeech, localAvailable } from '../utils/localSpeech';
const NativeSpeech = window.SpeechRecognition || window.webkitSpeechRecognition;

export default function useDriveVoice(userId, handle, onError) {
  const key = 'cloudspace-voice:' + userId;
  const [local, setLocal] = useState(() => {
    try { return localAvailable && (!NativeSpeech || localStorage.getItem(key + ':engine') === 'local'); }
    catch { return localAvailable && !NativeSpeech; }
  });
  const Recognition = local ? LocalSpeech : NativeSpeech;
  const [heard, setHeard] = useState('');
  const heardTimer = useRef(null);
  useEffect(() => () => clearTimeout(heardTimer.current), []);
  function changeEngine(value) {
    setLocal(value);
    setHeard('');
    try { localStorage.setItem(key + ':engine', value ? 'local' : 'browser'); } catch { /* Session only. */ }
  }
  const [enabled, setEnabled] = useState(() => {
    try { return Boolean(Recognition && userId && localStorage.getItem(key) === 'on'); }
    catch { return false; }
  });
  const [listening, setListening] = useState(false);
  const cancel = useRef(null);
  const mic = useRef(null);
  const active = useRef(enabled);
  const playback = useRef(null);
  const controls = useRef(null);
  const [speaking, setSpeaking] = useState(false);

  function silence() {
    playback.current = null;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    controls.current?.resume();
  }

  function speak(text, greeting = false, onStart) {
    if ((!greeting && !active.current) || !text || document.hidden ||
        !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    playback.current = utterance;
    window.speechSynthesis.cancel();
    const finish = () => {
      if (playback.current !== utterance) return;
      playback.current = null;
      setSpeaking(false);
      controls.current?.resume();
    };
    utterance.onstart = () => {
      if (playback.current !== utterance) return;
      controls.current?.suspend();
      setSpeaking(true);
      onStart?.();
    };
    utterance.onend = utterance.onerror = finish;
    try { window.speechSynthesis.speak(utterance); } catch { finish(); }
  }

  function toggle(value) {
    active.current = value;
    if (!value) {
      setHeard('');
      cancel.current?.();
      silence();
    }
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
      if (window.speechSynthesis?.speaking) {
        timer = setTimeout(begin, 250);
        return;
      }
      const started = Date.now();
      try {
        const session = new Recognition();
        session.lang = 'en-IN';
        session.continuous = true;
        session.interimResults = true;
        mic.current = session;
        session.onstart = () => {
          if (session === mic.current) setListening(true);
        };
        session.onresult = event => {
          if (window.speechSynthesis?.speaking) return;
          for (let i = event.resultIndex; i < event.results.length; i++) {
            if (session !== mic.current || document.hidden) return;
            const text = event.results[i][0].transcript.trim();
            if (!text) continue;
            setHeard(text);
            clearTimeout(heardTimer.current);
            if (event.results[i].isFinal) heardTimer.current = setTimeout(() => setHeard(''), 3000);
            if (event.results[i].isFinal) handle.current(text);
          }
        };
        session.onerror = event => {
          if (session !== mic.current || event.error === 'no-speech') return;
          if (event.error === 'audio-capture') return fail('No microphone available. Connect one and check your system input settings.');
          if (event.error === 'local-error') return fail('Could not start on-device speech. Check your connection for the English model download and retry.');
          if (localAvailable && !local && ['network', 'service-not-allowed', 'language-not-supported'].includes(event.error)) {
            return fail('Browser speech recognition is unavailable. Select On-device English and unmute to try again.');
          }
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
    controls.current = { suspend, resume: () => {
      clearTimeout(timer);
      if (alive) timer = setTimeout(begin, 180);
    } };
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
      controls.current = null;
      cancel.current = null;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', suspend);
      window.removeEventListener('pageshow', visibility);
    };
  }, [enabled, key, Recognition]);

  return { enabled, listening, toggle, speak, silence, speaking, supported: Boolean(Recognition),
    heard, local, changeEngine, canSwitch: Boolean(localAvailable && NativeSpeech) };
}
