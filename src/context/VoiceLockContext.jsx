import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { verifyVoicePhrase } from '../utils/voiceAuth';

const VoiceLockContext = createContext(null);

export function VoiceLockProvider({ userName, children }) {
  const [voiceVerified, setVoiceVerified] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('pending'); // 'pending' | 'verified' | 'mismatch'
  const [voiceMessage, setVoiceMessage] = useState('');

  const verify = useCallback((transcript) => {
    const result = verifyVoicePhrase(transcript, userName);
    if (result.matched) {
      setVoiceVerified(true);
      setVoiceStatus('verified');
      setVoiceMessage(result.message);
    } else {
      setVoiceVerified(false);
      setVoiceStatus('mismatch');
      setVoiceMessage(result.message);
    }
    return result;
  }, [userName]);

  const lock = useCallback(() => {
    setVoiceVerified(false);
    setVoiceStatus('pending');
    setVoiceMessage('');
  }, []);

  const value = useMemo(() => ({
    voiceVerified,
    voiceStatus,
    voiceMessage,
    verify,
    lock
  }), [voiceVerified, voiceStatus, voiceMessage, verify, lock]);

  return (
    <VoiceLockContext.Provider value={value}>
      {children}
    </VoiceLockContext.Provider>
  );
}

export function useVoiceLock() {
  const ctx = useContext(VoiceLockContext);
  if (!ctx) {
    return {
      voiceVerified: true,
      voiceStatus: 'verified',
      voiceMessage: '',
      verify: () => ({ matched: true, message: '' }),
      lock: () => {}
    };
  }
  return ctx;
}
