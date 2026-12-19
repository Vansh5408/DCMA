export const AUTH_COOKIE_NAMES = {
  ACCESS_TOKEN: 'dcam_access_token',
  REFRESH_TOKEN: 'dcam_refresh_token',
  CSRF_TOKEN: 'dcam_csrf_token',
} as const;

export const CSRF_HEADER_NAME = 'x-csrf-token';
export const AUTH_COOKIES_REFRESH_PATH = '/api/v1/auth';
