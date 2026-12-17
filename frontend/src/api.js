import axios from 'axios';

// In development Vite proxies /api to the backend (see vite.config.js).
// In production set VITE_API_URL to the deployed API, e.g. https://api.example.com/api
export const API_BASE = import.meta.env.VITE_API_URL || '/api';

// The session lives in an httpOnly cookie set by the API, so there is no token to store here.
// withCredentials makes the browser send that cookie even when the API is on another origin.
const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  withCredentials: true,
});

let unauthorizedHandler = null;

export const setUnauthorizedHandler = (handler) => {
  unauthorizedHandler = handler;
};

// These endpoints answer 401 as part of normal use (wrong password, not signed in yet).
const AUTH_PROBES = ['/auth/login', '/auth/register', '/auth/me'];

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Any other 401 means the session expired while the app was open: sign the user out.
    if (error.response?.status === 401 && !AUTH_PROBES.includes(error.config?.url)) {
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

/** Full-page URL that starts "Sign in with GitHub" (or links GitHub to the signed-in account). */
export const githubSignInUrl = ({ returnTo, link } = {}) => {
  const params = new URLSearchParams();
  if (returnTo) params.set('returnTo', returnTo);
  if (link) params.set('link', '1');
  const query = params.toString();
  return `${API_BASE}/auth/github${query ? `?${query}` : ''}`;
};

export default api;
