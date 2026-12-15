import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as authApi from '../api/auth';
import * as filesApi from '../api/files';
import * as foldersApi from '../api/folders';
import * as sharesApi from '../api/shares';
import * as trashApi from '../api/trash';

export const driveKeys = {
  all: ['drive'],
  profile: ['drive', 'profile'],
  contents: (folderId) => ['drive', 'contents', folderId || 'root'],
  starred: ['drive', 'starred'],
  recent: ['drive', 'recent'],
  trash: ['drive', 'trash'],
  shared: ['drive', 'shared'],
  duplicates: ['drive', 'duplicates'],
  activity: ['drive', 'activity'],
  search: (params) => ['drive', 'search', params]
};

export function useProfile() {
  return useQuery({
    queryKey: driveKeys.profile,
    queryFn: authApi.getProfile,
    retry: (count, error) => {
      const status = error.response?.status;
      return count < 3 && !error.code?.startsWith('auth/') &&
        (!status || status === 408 || status >= 500);
    },
    refetchOnWindowFocus: true
  });
}

export function useContents(folderId, enabled = true) {
  return useQuery({
    queryKey: driveKeys.contents(folderId),
    queryFn: () => foldersApi.getFolderContents(folderId),
    enabled
  });
}

export function useFilesPage(page, folderId) {
  const search = page === 'search';
  return useQuery({
    queryKey: search ? driveKeys.search({ folderId }) : page === 'starred' ? driveKeys.starred : page === 'recent' ? driveKeys.recent : driveKeys.contents(folderId),
    queryFn: () => {
      if (search) return filesApi.searchFiles({ name: folderId || undefined, limit: 30 });
      if (page === 'starred') return filesApi.getStarredFiles();
      if (page === 'recent') return filesApi.getRecentFiles();
      return foldersApi.getFolderContents(folderId);
    },
    enabled: !['trash', 'shared', 'search'].includes(page)
  });
}

export function useTrash(enabled = true) {
  return useQuery({ queryKey: driveKeys.trash, queryFn: trashApi.getTrash, enabled });
}

export function useShared(enabled = true) {
  return useQuery({ queryKey: driveKeys.shared, queryFn: sharesApi.getSharedWithMe, enabled });
}

export function useDuplicates(enabled = true) {
  return useQuery({ queryKey: driveKeys.duplicates, queryFn: filesApi.getDuplicateFiles, enabled });
}

export function useActivity(enabled = true) {
  return useQuery({ queryKey: driveKeys.activity, queryFn: () => filesApi.getActivity(), enabled });
}

function patchItem(data, id, updates) {
  if (!data) return data;
  if (Array.isArray(data)) return data.map((item) => item?.id === id ? { ...item, ...updates } : item);
  if (data.pages) return { ...data, pages: data.pages.map((page) => patchItem(page, id, updates)) };
  if (data.items || data.files || data.folders) {
    return {
      ...data,
      ...(data.items ? { items: patchItem(data.items, id, updates) } : {}),
      ...(data.files ? { files: patchItem(data.files, id, updates) } : {}),
      ...(data.folders ? { folders: patchItem(data.folders, id, updates) } : {})
    };
  }
  return data;
}

function removeItem(data, id) {
  if (!data) return data;
  if (Array.isArray(data)) return data.filter((item) => item?.id !== id);
  if (data.pages) return { ...data, pages: data.pages.map((page) => removeItem(page, id)) };
  if (data.items || data.files || data.folders) {
    return {
      ...data,
      ...(data.items ? { items: removeItem(data.items, id) } : {}),
      ...(data.files ? { files: removeItem(data.files, id) } : {}),
      ...(data.folders ? { folders: removeItem(data.folders, id) } : {})
    };
  }
  return data;
}

function optimisticMutation(queryClient, change) {
  const snapshots = queryClient.getQueriesData({ queryKey: driveKeys.all });
  snapshots.forEach(([key, data]) => queryClient.setQueryData(key, change(data)));
  return snapshots;
}

export function useResourceActions() {
  const queryClient = useQueryClient();
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: driveKeys.all }),
    queryClient.invalidateQueries({ queryKey: ['drive', 'profile'] }),
    queryClient.invalidateQueries({ queryKey: ['folder-picker'] })
  ]);
  const rename = useMutation({
    mutationFn: ({ item, name }) => item.type === 'folder'
      ? foldersApi.renameFolder(item.id, name)
      : filesApi.renameFile(item.id, name),
    onMutate: ({ item, name }) => optimisticMutation(queryClient, (data) => patchItem(data, item.id, { name })),
    onError: (_error, _variables, snapshots) => snapshots?.forEach(([key, data]) => queryClient.setQueryData(key, data)),
    onSettled: refresh
  });
  const star = useMutation({
    mutationFn: ({ item, value }) => filesApi.setFileStarred(item.id, value),
    onMutate: ({ item, value }) => optimisticMutation(queryClient, (data) => patchItem(data, item.id, { isStarred: value })),
    onError: (_error, _variables, snapshots) => snapshots?.forEach(([key, data]) => queryClient.setQueryData(key, data)),
    onSettled: refresh
  });
  const remove = useMutation({
    mutationFn: ({ item }) => item.type === 'folder'
      ? foldersApi.deleteFolder(item.id)
      : filesApi.deleteFile(item.id),
    onMutate: ({ item }) => optimisticMutation(queryClient, (data) => removeItem(data, item.id)),
    onError: (_error, _variables, snapshots) => snapshots?.forEach(([key, data]) => queryClient.setQueryData(key, data)),
    onSettled: refresh
  });
  const move = useMutation({
    mutationFn: ({ item, folderId }) => item.type === 'folder'
      ? foldersApi.moveFolder(item.id, folderId)
      : filesApi.moveFile(item.id, folderId),
    onSuccess: refresh
  });
  const copy = useMutation({
    mutationFn: ({ item, folderId }) => filesApi.copyFile(item.id, folderId),
    onSuccess: refresh
  });
  const create = useMutation({
    mutationFn: ({ name, parentId }) => foldersApi.createFolder(name, parentId),
    onSuccess: refresh
  });
  const restore = useMutation({
    mutationFn: ({ item }) => trashApi.restoreResource(item.type, item.id),
    onSuccess: refresh
  });
  const purge = useMutation({
    mutationFn: ({ item }) => trashApi.permanentlyDelete(item.type, item.id),
    onSuccess: refresh
  });
  return { rename, star, remove, move, copy, create, restore, purge };
}

export { filesApi, foldersApi, sharesApi, trashApi };
