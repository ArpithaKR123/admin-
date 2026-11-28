function resolveApiOrigin(): string {
  const raw = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const cleanedPath = parsed.pathname.replace(/\/+$/, '').replace(/\/api$/i, '');
    const normalizedOrigin = `${parsed.origin}${cleanedPath}`;
    const isTargetLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (typeof window !== 'undefined') {
      const browserHost = window.location.hostname;
      const isBrowserLocal = browserHost === 'localhost' || browserHost === '127.0.0.1';
      if (isTargetLocal && !isBrowserLocal) {
        return '';
      }
      if (normalizedOrigin === window.location.origin) {
        return '';
      }
    }
    return normalizedOrigin;
  } catch {
    return raw.replace(/\/api$/i, '');
  }
}

export const API_BASE_URL = resolveApiOrigin();

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}

export const SOCKET_BASE_URL: string | undefined = API_BASE_URL || undefined;
