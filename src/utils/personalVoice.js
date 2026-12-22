export function personalCommand(transcript, username) {
  const text = transcript.trim();
  const first = String(username || '').trim().split(/\s+/)[0];
  if (!first) return null;
  const escaped = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wake = new RegExp('^(?:(?:hey|hello|hi)\\s+)?' + escaped + '(?:[\\s,.:!?-]+|$)', 'iu');
  const match = text.match(wake);
  if (!match) return null;
  return 'Hey Drive ' + text.slice(match[0].length).trim();
}
