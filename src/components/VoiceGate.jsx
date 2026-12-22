import { useEffect, useRef, useState } from 'react';
import { Lock, LogOut, Mic, MicOff, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useVoiceLock } from '../context/VoiceLockContext';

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

export default function VoiceGate({ userName, onLogout }) {
  const { voiceVerified, voiceStatus, voiceMessage, verify } = useVoiceLock();
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState('');
  const recognitionRef = useRef(null);
  const firstName = String(userName || 'user').trim().split(/\s+/)[0] || 'user';

  useEffect(() => {
    return () => {
      try { recognitionRef.current?.abort(); } catch { /* noop */ }
      recognitionRef.current = null;
    };
  }, []);

  if (voiceVerified) return null;

  function stopListening() {
    try { recognitionRef.current?.abort(); } catch { /* noop */ }
    recognitionRef.current = null;
    setListening(false);
  }

  function handleTranscript(text) {
    const cleaned = String(text || '').trim();
    if (!cleaned) return;
    setHeard(cleaned);
    const result = verify(cleaned);
    if (result.matched) {
      stopListening();
      speakFeedback(result.message);
    } else {
      speakFeedback(result.message);
    }
  }

  function startListening() {
    setError('');
    if (!NativeSpeech) {
      setError('Speech recognition is not available in this browser. Type the phrase below to test.');
      return;
    }
    stopListening();
    try {
      const recognition = new NativeSpeech();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;
      recognitionRef.current = recognition;
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript.trim();
          if (!transcript) continue;
          setHeard(transcript);
          if (event.results[i].isFinal) {
            handleTranscript(transcript);
          }
        }
      };
      recognition.onerror = (event) => {
        if (event.error === 'no-speech') return;
        setListening(false);
        setError(
          ['not-allowed', 'service-not-allowed'].includes(event.error)
            ? 'Microphone permission denied. Allow microphone access or type the phrase below.'
            : 'Could not hear your voice. Try again or type the phrase below.'
        );
      };
      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
          setListening(false);
        }
      };
      recognition.start();
    } catch {
      setListening(false);
      setError('Could not start microphone. Try again or type the phrase below.');
    }
  }

  function submitManual(event) {
    event.preventDefault();
    if (!manualInput.trim()) return;
    handleTranscript(manualInput);
    setManualInput('');
  }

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
              Application permissions are disabled until your voice matches.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-700">
          Say <strong className="text-slate-900">&ldquo;I am {firstName}&rdquo;</strong> to unlock your Drive.
          Creating folders, uploading, deleting, and other actions stay disabled until verified.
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
            onClick={listening ? stopListening : startListening}
          >
            {listening ? <><MicOff size={16} /> Listening… Stop</> : <><Mic size={16} /> Verify Voice</>}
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

        <form onSubmit={submitManual} className="mt-3 flex items-center gap-2">
          <input
            type="text"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            placeholder={`Or type: I am ${firstName}`}
            aria-label="Voice verification phrase"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
          />
          <button type="submit" className="btn-secondary text-xs">
            Verify
          </button>
        </form>
      </div>
    </div>
  );
}
