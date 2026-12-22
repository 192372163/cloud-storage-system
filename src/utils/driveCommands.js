import { taskCommand } from './assistantCommands.js';

const pages = new Map([
  ['drive', '/drive'], ['my drive', '/drive'], ['home', '/drive'],
  ['recent', '/recent'], ['recent files', '/recent'], ['starred', '/starred'],
  ['shared with me', '/shared-with-me'], ['trash', '/trash'], ['activity', '/activity'],
  ['screen share', '/screen-share'], ['duplicates', '/duplicates'], ['ai search', '/ai-search']
]);

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function parseCommand(transcript) {
  const match = transcript.trim().match(/^hey[\s,]+drive\b[\s,:-]*(.*)$/i);
  if (!match) return null;
  const text = match[1].replace(/[.!?]+$/, '').trim();
  const key = normalize(text);
  if (['', 'hi', 'hello', 'are you there', 'are you listening'].includes(key)) return { action: 'wake' };
  if (['how does mcp work', 'how mcp works', 'how do you work'].includes(key)) return { action: 'explainTools' };
  const task = taskCommand(text);
  if (task) return task;
  const move = text.match(/^(?:move|put|take)\s+(.+?)\s+(?:to|into|in)\s+(?:the\s+)?(?:folder\s+)?(.+)$/i);
  if (move) {
    const target = normalize(move[1]).replace(/^the /, '').replace(/^(file|folder) | (file|folder)$/g, '');
    const type = normalize(move[1]).match(/^(file|folder) | (file|folder)$/)?.slice(1).find(Boolean);
    return { action: 'move', name: target, type, selected: ['this', 'that', 'it', 'selected'].includes(target), destination: normalize(move[2]) };
  }
  const share = text.match(/^(?:share|send)\s+(.+?)(?:\s+(?:with|to)\s+(.+?))?\s+(?:on|via|through|using|to|in)\s+whats?\s*app$/i);
  if (share) {
    const raw = normalize(share[1]).replace(/^the /, '');
    const type = raw.match(/^(file|folder) | (file|folder)$/)?.slice(1).find(Boolean);
    const name = raw.replace(/^(file|folder) | (file|folder)$/g, '').trim();
    return { action: 'share', name, type, selected: ['this', 'that', 'it', 'selected'].includes(name), recipient: share[2] };
  }
  if (key === 'confirm request') return { action: 'confirmRequest' };
  if (['stop listening', 'stop', 'mute', 'mute microphone', 'mute yourself'].includes(key)) return { action: 'stop' };
  const choice = key.match(/^(?:choose|open|select)(?: number| option)? (one|two|three|four|five|[1-5])$/);
  if (choice) {
    const number = Number(choice[1]) || ['one', 'two', 'three', 'four', 'five'].indexOf(choice[1]) + 1;
    return { action: 'choose', index: number - 1 };
  }
  if (['close preview', 'close file'].includes(key)) return { action: 'closePreview' };
  if (key === 'cancel') return { action: 'cancel' };
  if (key === 'confirm share') return { action: 'confirm' };
  if (key === 'confirm move') return { action: 'confirmMove' };
  if (key === 'open whatsapp' || key === 'open whats app') return { action: 'whatsapp' };
  if (key === 'go back') return { action: 'back' };
  const search = text.match(/^(?:find|search(?: for)?)\s+(.+)$/i);
  if (search) return { action: 'search', query: search[1] };
  const open = text.match(/^(?:please\s+)?(?:open|show|go to|take me to|navigate to)\s+(.+)$/i);
  if (!open) return { action: 'help' };
  let name = normalize(open[1]).replace(/^the /, '');
  if (open && pages.has(name)) return { action: 'navigate', path: pages.get(name) };
  const type = name.match(/^(?:file|folder)\b|\b(?:file|folder)$/)?.[0];
  name = name.replace(/^(?:file|folder)\b|\b(?:file|folder)$/g, '').trim().replace(/^(?:called|named) /, '');
  const selected = ['this', 'that', 'selected', 'it', 'this selected'].includes(name);
  if (!selected && !name) return { action: 'help' };
  return { action: 'open', type, name, selected };
}

export function matchItems(command, items, selected) {
  const candidates = items.filter(item => !command.type || item.type === command.type);
  if (command.selected) {
    return candidates.filter(item => selected.some(s => s.id === item.id && s.type === item.type));
  }
  return candidates.filter(item => {
    const name = item.name || '';
    return normalize(name) === command.name ||
      (item.type === 'file' && normalize(name.replace(/\.[^.]+$/, '')) === command.name);
  });
}

export function folderPaths(folders, name) {
  const byId = new Map(folders.map(folder => [folder.id, folder]));
  const parts = name.split(/ (?:inside|in) /).reverse();
  const results = [];
  for (const folder of folders) {
    if (normalize(folder.name) !== name && normalize(folder.name) !== parts.at(-1)) continue;
    const path = [];
    const seen = new Set();
    let current = folder;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      path.unshift({ id: current.id, name: current.name });
      if (!current.parentId) break;
      current = byId.get(current.parentId);
    }
    if (!current || current.parentId) continue;
    if (normalize(folder.name) === name || (path.length >= parts.length &&
        path.slice(-parts.length).every((entry, i) => normalize(entry.name) === parts[i]))) {
      results.push(path);
    }
  }
  return results;
}

export function whatsappUrl(name, url, expiry = 'expires in 24 hours') {
  const label = expiry ? 'View-only link (' + expiry + ')' : 'View-only link';
  return 'https://wa.me/?text=' + encodeURIComponent(name + '\n' + label + '\n' + url);
}

export function whatsappShareUrl(name, share) {
  if (!share?.url || !share.token || share.sharedWithUid || share.permission !== 'viewer') return null;
  const expiry = share.expiresAt ? new Date(share.expiresAt) : null;
  if (expiry && !(expiry.getTime() > Date.now())) return null;
  return whatsappUrl(name, share.url, expiry ? 'expires ' + expiry.toUTCString() : '');
}
