import { api, dataOf } from './client';
import { auth } from '../firebase';

export async function getProfile() {
  const user = auth?.currentUser;
  const read = async () => dataOf(await api.get('/auth/profile', { timeout: 30000 }));
  let profile;
  try {
    profile = await read();
  } catch (error) {
    if (error.response?.status !== 401 || !user || auth.currentUser !== user) throw error;
    await user.getIdToken(true);
    if (auth.currentUser !== user) throw error;
    profile = await read();
  }
  if (!Number.isFinite(profile?.storageUsed) || profile.storageUsed < 0 ||
      !Number.isFinite(profile.storageLimit) || profile.storageLimit <= 0) {
    throw new Error('Storage usage is unavailable.');
  }
  return profile;
}

export async function updateProfile(name) {
  return dataOf(await api.put('/auth/profile', { name }));
}
