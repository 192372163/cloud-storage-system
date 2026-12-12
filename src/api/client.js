import axios from 'axios';
import { auth } from '../firebase';
import { getAuthErrorMessage } from '../utils/auth';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api/v1',
  headers: { Accept: 'application/json' }
});

api.interceptors.request.use(async (config) => {
  const user = auth?.currentUser;
  if (user && !config.skipAuth) {
    config.headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  delete config.skipAuth;
  return config;
});

export function dataOf(response) {
  return response.data.data;
}

export function getErrorMessage(error) {
  if (error?.code?.startsWith('auth/')) {
    return getAuthErrorMessage(error);
  }
  return error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.';
}
