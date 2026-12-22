export function uploadStatus(uploads) {
  const active = uploads.filter(item => item.status === 'uploading').length;
  const failed = uploads.filter(item => item.status === 'error').length;
  const errorText = failed === 1 ? '1 upload failed' : failed + ' uploads failed';
  if (!active) return failed ? errorText : 'Uploads complete';
  return 'Uploading ' + active + (active === 1 ? ' file' : ' files') + (failed ? ' · ' + errorText : '');
}
