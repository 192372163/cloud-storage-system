import { useEffect, useRef, useState } from 'react';
import { Lock, LogOut, Mic, MicOff, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useVoiceLock } from '../context/VoiceLockContext';
import { LocalSpeech, localAvailable } from '../utils/localSpeech';
import { verifyVoicePhrase } from '../utils/voiceAuth';

const NativeSpeech = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

function speakFeedback(text) {
  if (!text || typeof window === 'undefined' || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    window.speechSynthesis.speak(utterance);
  } catch { /* Ignore speech synthesis errors. */ }
}

const LISTEN_DURATION_MS = 5000;

export default function VoiceGate({ userName, onLogout }) {
  const { voiceVerified, voiceStatus, voiceMessage, verify } = useVoiceLock();
  const [listening, setListening] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [heard, setHeard] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const timeoutRef = useRef(null);
  const countdownRef = useRef(null);
  const latestHeardRef = useRef('');
  const verifiedRef = useRef(voiceVerified);
  verifiedRef.current = voiceVerified;
  const firstName = String(userName || 'user').trim().split(/\s+/)[0] || 'user';

  function clearTimers() {
    if (timeoutRef.current) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (countdownRef.current) {
      window.clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
    setSecondsLeft(0);
  }

  function stopListening() {
    clearTimers();
    const session = recognitionRef.current;
    recognitionRef.current = null;
    try { session?.abort(); } catch { /* noop */ }
    setListening(false);
  }

  function handleTranscript(text, isFinal = true) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return;
    latestHeardRef.current = cleaned;
    setHeard(cleaned);
    if (!isFinal) {
      if (verifyVoicePhrase(cleaned, userName).matched) {
        const result = verify(cleaned);
        if (result.matched) {
          stopListening();
          speakFeedback(result.message);
        }
      }
      return;
    }
    const result = verify(cleaned);
    if (result.matched) {
      stopListening();
      speakFeedback(result.message);
    } else {
      speakFeedback(result.message);
    }
  }

  function startListening(useLocal = !NativeSpeech) {
    setError('');
    const Recognition = useLocal ? (localAvailable ? LocalSpeech : null) : NativeSpeech;
    if (!Recognition) {
      setError('Speech recognition is not available in this browser. Use Chrome or Edge to verify by voice.');
      return;
    }
    stopListening();
    latestHeardRef.current = '';
    try {
      const recognition = new Recognition();
      if (!useLocal) {
        recognition.lang = 'en-IN';
        recognition.continuous = true;
        recognition.interimResults = true;
      }
      recognitionRef.current = recognition;

      const deadline = Date.now() + LISTEN_DURATION_MS;
      setSecondsLeft(Math.ceil(LISTEN_DURATION_MS / 1000));
      countdownRef.current = window.setInterval(() => {
        const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        setSecondsLeft(remaining);
      }, 250);
      timeoutRef.current = window.setTimeout(() => {
        if (recognitionRef.current === recognition) {
          const finalHeard = latestHeardRef.current;
          stopListening();
          if (!verifiedRef.current) {
            if (finalHeard) {
              const result = verify(finalHeard);
              if (result.matched) {
                speakFeedback(result.message);
                return;
              }
            }
            setError('5-second voice check ended without a match. Click Verify Voice to try again.');
          }
        }
      }, LISTEN_DURATION_MS);

      recognition.onstart = () => {
        if (recognitionRef.current === recognition) setListening(true);
      };
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript.trim();
          if (!transcript) continue;
          handleTranscript(transcript, Boolean(event.results[i].isFinal));
        }
      };
      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        if (event.error === 'no-speech' || event.error === 'aborted') return;
        if (!useLocal && localAvailable && ['network', 'service-not-allowed', 'language-not-supported'].includes(event.error)) {
          startListening(true);
          return;
        }
        stopListening();
        setError(
          event.error === 'audio-capture'
            ? 'No microphone detected. Connect a microphone and click Verify Voice.'
            : ['not-allowed', 'service-not-allowed'].includes(event.error)
              ? 'Microphone permission denied. Allow microphone access and click Verify Voice.'
              : event.error === 'network'
                ? 'Speech service network error. Check your connection and click Verify Voice.'
                : 'Could not hear your voice. Click Verify Voice and try again.'
        );
      };
      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          clearTimers();
          recognitionRef.current = null;
          setListening(false);
        }
      };
      recognition.start();
    } catch {
      stopListening();
      setError('Could not start microphone. Click Verify Voice and try again.');
    }
  }

  useEffect(() => {
    if (voiceVerified) return undefined;
    let alive = true;
    // Defer past React Strict Mode's initial discarded mount before requesting the microphone.
    queueMicrotask(() => {
      if (alive && !verifiedRef.current) startListening();
    });
    return () => {
      alive = false;
      stopListening();
    };
  }, [voiceVerified]);

  if (voiceVerified) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-gate-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-800 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${voiceStatus === 'mismatch' ? 'bg-rose-100 text-rose-600' : 'bg-brand-50 text-brand-600'}`}>
            {voiceStatus === 'mismatch' ? <ShieldAlert size={22} /> : <Lock size={22} />}
          </span>
          <div>
            <h2 id="voice-gate-title" className="text-base font-bold text-slate-900">
              Voice Verification Required
            </h2>
            <p className="text-xs text-slate-500">
              Login stays locked until your voice matches your username.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
          Say <strong className="text-slate-900">&ldquo;{firstName}&rdquo;</strong> or{' '}
          <strong className="text-slate-900">&ldquo;I am {firstName}&rdquo;</strong> within 5 seconds to unlock your Drive.
        </div>

        {voiceMessage && (
          <div
            role="alert"
            className={`mt-3 flex items-center gap-2 rounded-xl p-3 text-xs font-semibold ${voiceStatus === 'mismatch' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}
          >
            {voiceStatus === 'mismatch' ? <ShieldAlert size={16} /> : <ShieldCheck size={16} />}
            <span>{voiceMessage}</span>
          </div>
        )}

        {heard && (
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
            Heard: <strong>{heard}</strong>
          </p>
        )}

        {error && (
          <p className="mt-3 text-xs text-rose-600">{error}</p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className={listening ? 'btn-danger flex-1 justify-center' : 'btn-primary flex-1 justify-center'}
            onClick={listening ? stopListening : () => startListening()}
          >
            {listening ? <><MicOff size={16} /> Listening ({secondsLeft}s)… Stop</> : <><Mic size={16} /> Verify Voice</>}
          </button>
          <button
            type="button"
            className="btn-secondary justify-center"
            onClick={onLogout}
            title="Sign out"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
