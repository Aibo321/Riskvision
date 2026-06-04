import { AuthResponse, AuthUser } from '../types/auth';

const TOKEN_STORAGE_KEY = 'valora_token';
const USER_STORAGE_KEY = 'valora_user';
const LEGACY_STORAGE_PREFIX = ['risk', 'vision'].join('');
const LEGACY_TOKEN_STORAGE_KEY = `${LEGACY_STORAGE_PREFIX}_token`;
const LEGACY_USER_STORAGE_KEY = `${LEGACY_STORAGE_PREFIX}_user`;

export const saveSession = (payload: AuthResponse) => {
  localStorage.setItem(TOKEN_STORAGE_KEY, payload.token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(payload.user));
  localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
};

export const clearSession = () => {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  localStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
  localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
};

export const getToken = () => localStorage.getItem(TOKEN_STORAGE_KEY) || localStorage.getItem(LEGACY_TOKEN_STORAGE_KEY);

export const getUser = (): AuthUser | null => {
  const raw = localStorage.getItem(USER_STORAGE_KEY) || localStorage.getItem(LEGACY_USER_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
};
