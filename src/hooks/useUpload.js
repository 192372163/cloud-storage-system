import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { getErrorMessage } from '../api/client';
import { uploadFile } from '../api/files';
import { driveKeys } from './useDrive';

const MAX_FILE_BYTES = Number(import.meta.env.VITE_MAX_FILE_SIZE_BYTES || 52428800);

export function useUpload(folderId, profile, setPlansOpen) {
  const [uploads, setUploads] = useState([]);
  const controllers = useRef(new Map());
  const queryClient = useQueryClient();

  const startUploads = useCallback(async (fileList) => {
    const files = Array.from(fileList);
    if (!files.length) return;
    if (!profile) {
      toast.error('Storage details are still loading. Please try uploading again in a moment.');
      return;
    }
    const tooLarge = files.filter((file) => file.size > MAX_FILE_BYTES);
    const maxAllowed = files.filter((file) => file.size <= MAX_FILE_BYTES);
    if (tooLarge.length) {
      toast.error(`${tooLarge[0].name} exceeds the ${formatBytes(MAX_FILE_BYTES)} file limit.`);
    }
    const total = maxAllowed.reduce((sum, file) => sum + file.size, 0);
    const remaining = (profile?.storageLimit || 0) - (profile?.storageUsed || 0);
    const alreadyUploading = uploads
      .filter((upload) => upload.status === 'uploading')
      .reduce((sum, upload) => sum + upload.size, 0);
    if (profile && total + alreadyUploading > remaining) {
      setPlansOpen(true);
      toast.error('These files exceed your available storage. Remove some files or free up space first.');
      return;
    }
    const batch = maxAllowed.map((file) => ({
      id: `${file.name}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name,
      size: file.size,
      progress: 0,
      status: 'uploading'
    }));
    setUploads((current) => [...batch, ...current]);

    await Promise.all(batch.map(async (entry, index) => {
      const file = maxAllowed[index];
      const controller = new AbortController();
      controllers.current.set(entry.id, controller);
      try {
        await uploadFile(file, folderId, controller.signal, (progress) => {
          setUploads((current) => current.map((upload) => upload.id === entry.id ? { ...upload, progress } : upload));
        });
        setUploads((current) => current.map((upload) => upload.id === entry.id ? { ...upload, progress: 100, status: 'complete' } : upload));
      } catch (error) {
        if (controller.signal.aborted) {
          setUploads((current) => current.filter((upload) => upload.id !== entry.id));
        } else {
          setUploads((current) => current.map((upload) => upload.id === entry.id ? { ...upload, status: 'error', error: getErrorMessage(error) } : upload));
          if (error.response?.data?.error?.code === 'STORAGE_QUOTA_EXCEEDED') setPlansOpen(true);
          toast.error(`${file.name}: ${getErrorMessage(error)}`);
        }
      } finally {
        controllers.current.delete(entry.id);
        queryClient.invalidateQueries({ queryKey: driveKeys.all });
      }
    }));
  }, [folderId, profile, queryClient, uploads, setPlansOpen]);

  const cancel = useCallback((id) => controllers.current.get(id)?.abort(), []);
  const clearCompleted = useCallback(() => setUploads((current) => current.filter((upload) => upload.status === 'uploading')), []);
  return { uploads, startUploads, cancel, clearCompleted };
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / (1024 ** index)).toFixed(index ? 1 : 0)} ${units[index]}`;
}
