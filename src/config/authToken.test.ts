import { afterEach, expect, it, vi } from 'vitest';
import { clearAccessToken, getAccessToken, saveAccessToken } from './authToken';

afterEach(() => { vi.restoreAllMocks(); sessionStorage.clear(); });
it('persists and removes the token using sessionStorage only', () => {
  saveAccessToken('test-token'); expect(getAccessToken()).toBe('test-token');
  clearAccessToken(); expect(getAccessToken()).toBeNull();
});
it('treats denied storage as no restorable session and permits logout cleanup', () => {
  const denied = () => { throw new DOMException('Storage denied', 'SecurityError'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied);
  expect(getAccessToken()).toBeNull(); expect(clearAccessToken).not.toThrow();
});
it('does not pretend login persistence succeeded when storage is denied', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Storage denied', 'SecurityError'); });
  expect(() => saveAccessToken('test-token')).toThrow('Storage denied');
  expect(getAccessToken()).toBeNull();
});
