import axios from 'axios';

const TOKEN_KEY = 'token';

// localStorage can throw (private mode, blocked storage), so every access is guarded.
export const tokenStorage = {
  get() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      // Session will only last until reload.
    }
  },
  clear() {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      // Nothing to clear.
    }
  },
};

// In development Vite proxies /api to the backend (see vite.config.js).
// In production set VITE_API_URL to the deployed API, e.g. https://api.example.com/api
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000,
});

let unauthorizedHandler = null;

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // A 401 on an authenticated request means the session expired: sign the user out.
    // (A 401 from the login form itself has no token attached and is just a wrong password.)
    if (error.response?.status === 401 && error.config?.headers?.Authorization) {
      unauthorizedHandler?.();
    }
    return Promise.reject(error);
  }
);

export const getErrorMessage = (error, fallback = 'Something went wrong') => {
  if (!error?.response) {
    return 'Cannot reach the server. Check that the API is running.';
  }
  return error.response.data?.error?.message || fallback;
};

export default api;
