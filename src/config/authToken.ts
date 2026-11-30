/**
 * Session storage helpers for the JWT access token.
 *
 * The token lives in sessionStorage only (approved decision): no localStorage,
 * no cookies and no refresh tokens.
 */
const ACCESS_TOKEN_STORAGE_KEY = 'mp_access_token';

export function getAccessToken(): string | null {
  // Privacy settings can deny storage access; restoration must still finish.
  try { return sessionStorage.getItem(ACCESS_TOKEN_STORAGE_KEY); }
  catch { return null; }
}

export function saveAccessToken(token: string): void {
  sessionStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
}

export function clearAccessToken(): void {
  // Logout must clear the application state even if the browser denies storage.
  try { sessionStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY); }
  catch { /* No alternative persistence is used. */ }
}
