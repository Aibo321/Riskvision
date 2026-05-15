import { AuthResponse, AuthUser } from '../types/auth';

const TOKEN_STORAGE_KEY = 'riskvision_token';
const USER_STORAGE_KEY = 'riskvision_user';

export const saveSession = (payload: AuthResponse) => {
  localStorage.setItem(TOKEN_STORAGE_KEY, payload.token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(payload.user));
};

export const clearSession = () => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
};

export const getToken = () => localStorage.getItem(TOKEN_STORAGE_KEY);

export const getUser = (): AuthUser | null => {
  const raw = localStorage.getItem(USER_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
};
