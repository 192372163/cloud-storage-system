export function searchTarget(path, input) {
  const route = path === '/ai-search' ? path : '/search';
  const query = input.trim();
  if (query) return route + '?q=' + encodeURIComponent(query);
  return route === '/ai-search' ? route : '/drive';
}

// Rank the already loaded files without sending their contents to another service.
export function rankFiles(files, query) {
  const phrase = query.trim().toLowerCase();
  if (!phrase) return files;
  const words = [...new Set(phrase.split(/\s+/))];
  const matches = [];
  for (const file of files) {
    const name = file.name.toLowerCase();
    const summary = (file.summary || '').toLowerCase();
    let score = name === phrase ? 20 : name.includes(phrase) ? 10 : 0;
    for (const word of words) {
      if (name.includes(word)) score += 4;
      else if (summary.includes(word)) score += 1;
      else { score = 0; break; }
    }
    if (score) matches.push({ file, score });
  }
  return matches.sort((a,b) => b.score - a.score).map(match => match.file);
}
