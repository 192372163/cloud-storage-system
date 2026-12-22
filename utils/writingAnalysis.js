export function analyzeWriting(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  const words = normalized.match(/\b[\w’'-]+\b/g) || [];
  if (words.length < 80) return { estimate: 'Insufficient text', signals: [], wordCount: words.length };
  const signals = [];
  const formulaic = normalized.match(/\b(furthermore|moreover|in conclusion|it is important to note|in today.s (?:world|landscape)|delve into|tapestry)\b/gi) || [];
  if (formulaic.length >= 3) signals.push('Repeated formal transitions or stock phrases');
  const sentences = normalized.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
  const lengths = sentences.map(sentence => (sentence.match(/\b[\w’'-]+\b/g) || []).length);
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  const variance = lengths.reduce((a, b) => a + (b - mean) ** 2, 0) / lengths.length;
  if (lengths.length >= 5 && Math.sqrt(variance) / mean < 0.25) signals.push('Similar sentence lengths');
  if (/\b(I|my|we|our)\b/i.test(normalized)) signals.push('First-person language');
  return {
    estimate: formulaic.length >= 3 && signals.includes('Similar sentence lengths')
      ? 'Some AI-like writing patterns'
      : 'Authorship undetermined',
    signals,
    wordCount: words.length
  };
}

export function simplifyWriting(text) {
  const replacements = [
    [/\butilize\b/gi, 'use'], [/\butilizes\b/gi, 'uses'],
    [/\bcommence\b/gi, 'start'], [/\bterminate\b/gi, 'end'],
    [/\bin order to\b/gi, 'to'], [/\bdue to the fact that\b/gi, 'because'],
    [/\bat this point in time\b/gi, 'now'], [/\bprior to\b/gi, 'before'],
    [/\bsubsequent to\b/gi, 'after'], [/\ba large number of\b/gi, 'many']
  ];
  return replacements.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), String(text || ''));
}
