const sites = new Map([
  ['google', 'https://www.google.com/'],
  ['gmail', 'https://mail.google.com/'],
  ['youtube', 'https://www.youtube.com/'],
  ['google maps', 'https://www.google.com/maps/'],
  ['google drive', 'https://drive.google.com/'],
  ['google calendar', 'https://calendar.google.com/'],
  ['github', 'https://github.com/'],
  ['chatgpt', 'https://chatgpt.com/'],
  ['claude', 'https://claude.ai/']
]);

export function webCommand(text) {
  const request = text.trim().replace(/^(?:please\s+)?/i, '')
    .replace(/\b(you tube|g mail|git hub|chat gpt)\b/gi, word => word.replace(' ', ''));
  if (/^(?:open here|open in this tab)$/i.test(request)) return { action: 'openHere' };
  const browser = request.match(/^(?:go to|open|launch|start|use) (?:the )?(?:google chrome|chrome|browser)(?: browser)?(?:[,\s]+(?:and |then )?(.+))?$/i);
  if (browser && !browser[1]) return { action: 'browser' };
  const command = browser?.[1] || request;
  const site = command.replace(/^(?:open|go to|launch|take me to) /i, '').toLowerCase();
  if ((browser || site !== command.toLowerCase()) && sites.has(site)) {
    return { action: 'launch', url: sites.get(site) };
  }
  const prefix = command.match(/^(?:(?:open|go to) (google maps|google|youtube)[, ]+and search|search (?:on )?(google maps|google|chrome|youtube|the web|web))(?: for)? (.+)$/i);
  const suffix = command.match(/^(?:search(?: for)?|find|look up) (.+?) (?:on|in|using) (google|chrome|youtube|google maps|the web)$/i);
  const query = prefix?.[3] || suffix?.[1] || (browser && command.match(/^(?:search(?: for)?|find|look up) (.+)$/i)?.[1]);
  if (!query) return browser ? { action: 'browser' } : null;
  const engine = (prefix?.[1] || prefix?.[2] || suffix?.[2] || 'google').toLowerCase();
  const base = engine === 'youtube' ? 'https://www.youtube.com/results?search_query='
    : engine === 'google maps' ? 'https://www.google.com/maps/search/?api=1&query='
    : 'https://www.google.com/search?q=';
  return { action: 'launch', url: base + encodeURIComponent(query) };
}
