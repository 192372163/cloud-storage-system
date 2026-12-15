import AppError from '../utils/AppError.js';

// Development only. Reuse the signed-in user's access, never the server's admin credentials.
export function previewStorage(authorization, request = fetch) {
  async function call(path, method, body) {
    const response = await request('https://cloud-storage-system-1-7h4r.onrender.com/api/v1/files/' + path, {
      headers: { Authorization: authorization }, method, body, redirect: 'error', signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      throw new AppError(failure.message || 'Storage request failed.', response.status);
    }
    return response;
  }
  return {
    async summarize(id) {
      const response = await call(encodeURIComponent(id) + '/summarize', 'POST');
      return (await response.json()).data;
    },
    async readEncrypted(file) {
      if (!file.isEncrypted) return null;
      const response = await call(encodeURIComponent(file.id) + '/download', 'GET');
      return Buffer.from(await response.arrayBuffer());
    },
    async upload(file, folderId) {
      const body = new FormData();
      body.append('files', new Blob([file.buffer], { type: file.mimetype }), file.originalname);
      if (folderId) body.append('folderId', folderId);
      return (await (await call('upload', 'POST', body)).json()).data;
    }
  };
}
