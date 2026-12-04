import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { apiUrl } from '../lib/api';

export const OfflineFallback: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [checking, setChecking] = useState(false);
  const [retryNote, setRetryNote] = useState<string | null>(null);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setRetryNote(null);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleRetryConnection = useCallback(async () => {
    setChecking(true);
    setRetryNote(null);
    try {
      const res = await fetch(apiUrl('/api/health'), {
        method: 'GET',
        cache: 'no-store',
      });
      if (res.ok) {
        setIsOnline(true);
        window.location.reload();
        return;
      }
      setRetryNote('Server is still unreachable. Check your internet connection.');
    } catch {
      setIsOnline(false);
      setRetryNote('Still offline. Please check your Wi-Fi or mobile data and try again.');
    } finally {
      setChecking(false);
    }
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-[95] rounded-lg border border-light-outline-variant bg-light-surface p-4 shadow-xl"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-md bg-warning/15 text-warning flex items-center justify-center shrink-0">
          <WifiOff className="w-5 h-5" />
        </div>
        <div className="flex-1 flex flex-col gap-1.5">
          <h2 className="font-title text-[14px] font-semibold text-light-on-surface">
            NEXVIA is currently offline
          </h2>
          <p className="text-[12px] text-light-outline">
            Network connection unavailable. Cached screens remain accessible, and live bus GPS updates will resume once reconnected.
          </p>
          {retryNote && (
            <p className="text-[11px] font-medium text-warning">{retryNote}</p>
          )}
          <div className="pt-1">
            <button
              type="button"
              disabled={checking}
              onClick={handleRetryConnection}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-white hover:bg-light-primary-container text-[12px] font-semibold disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking Connection...' : 'Retry Connection'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
