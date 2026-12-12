export function formatBytes(bytes = 0) {
  if (!Number.isFinite(Number(bytes)) || bytes === null || bytes === undefined) return '—';
  if (Number(bytes) === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const amount = bytes / (1024 ** index);
  return `${amount.toFixed(index === 0 || amount >= 10 ? 0 : 1)} ${units[index]}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function fileKind(mimeType = '', name = '') {
  const type = mimeType.toLowerCase();
  const extension = name.split('.').pop()?.toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';
  if (type === 'application/pdf' || extension === 'pdf') return 'pdf';
  if (type.startsWith('text/') || ['txt', 'md', 'csv', 'json'].includes(extension)) return 'text';
  if (type.includes('spreadsheet') || ['xlsx', 'xls', 'csv'].includes(extension)) return 'sheet';
  if (type.includes('presentation') || ['ppt', 'pptx'].includes(extension)) return 'slides';
  if (type.includes('word') || ['doc', 'docx'].includes(extension)) return 'document';
  if (['zip', 'rar', '7z', 'gz'].includes(extension)) return 'archive';
  return 'file';
}
