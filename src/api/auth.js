import { api, dataOf } from './client';

export async function getProfile() {
  return dataOf(await api.get('/auth/profile'));
}

export async function updateProfile(name) {
  return dataOf(await api.put('/auth/profile', { name }));
}
