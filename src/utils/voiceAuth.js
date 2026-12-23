function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractClaimedName(transcript) {
  const text = normalize(transcript);
  if (!text) return '';
  const match = text.match(/^(?:(?:hey|hi|hello)\s+)?(?:i\s*am|im|my\s+name\s+is|this\s+is)\s+(.+)$/);
  return match ? match[1].trim() : text;
}

export function namesMatch(claimed, actual) {
  const c = normalize(claimed);
  const a = normalize(actual);
  if (!c || !a) return false;
  if (c === a) return true;
  const actualFirst = a.split(' ')[0];
  const claimedFirst = c.split(' ')[0];
  if (c === actualFirst || claimedFirst === actualFirst) return true;
  return false;
}

export function verifyVoicePhrase(transcript, userName) {
  const displayName = String(userName || 'user').trim() || 'user';
  const claimed = extractClaimedName(transcript);
  if (!claimed) {
    return {
      matched: false,
      claimed: '',
      message: `${displayName} voice not match`
    };
  }
  const matched = namesMatch(claimed, displayName);
  return {
    matched,
    claimed,
    message: matched
      ? `${displayName} voice matched. Access granted.`
      : `${displayName} voice not match`
  };
}
