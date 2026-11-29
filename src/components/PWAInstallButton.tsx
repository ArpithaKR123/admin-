import React, { useState } from 'react';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'parent' | 'login';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  label = 'Install App',
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const buttonClass =
    variant === 'parent'
      ? 'w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#EFF4FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] text-[#002550] text-[12.5px] font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0'
      : variant === 'login'
      ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-secondary/40 bg-light-secondary-container/30 hover:bg-light-secondary-container/60 text-light-primary text-[12px] font-semibold whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-secondary/40 bg-white hover:bg-light-surface-container text-light-primary text-[12px] font-semibold whitespace-nowrap shrink-0';

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white border border-light-outline-variant p-6 shadow-2xl text-light-on-surface flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#EFF4FF] text-[#002550] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </span>
                <div>
                  <h3 id="pwa-install-guide-title" className="text-[16px] font-bold text-[#0B1C30]">
                    Install NEXVIA App
                  </h3>
                  <p className="text-[12px] text-[#64748B]">
                    Full-screen standalone app for Admin &amp; Parent
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] p-3 flex flex-col gap-2.5">
                <p className="text-[12.5px] text-[#1E3A5F] leading-snug">
                  Browsers disable native app installation inside embedded preview frames. Open NEXVIA in its own browser tab to install it as an app:
                </p>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowGuide(false)}
                  className="w-full min-h-[40px] rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open App in Browser Tab</span>
                </a>
              </div>
            )}

            {isIOS ? (
              <ol className="text-[13.5px] text-[#334155] flex flex-col gap-2 list-decimal pl-5">
                <li>
                  Open this site directly in <strong>Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  Tap the <strong>Share</strong> icon in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </li>
              </ol>
            ) : (
              <ol className="text-[13.5px] text-[#334155] flex flex-col gap-2 list-decimal pl-5">
                <li>
                  Make sure NEXVIA is open in its own <strong>Chrome / Edge</strong> browser tab (not inside an embedded preview frame).
                </li>
                <li>
                  <strong>Windows Chrome:</strong> Click the <strong>Install icon</strong> in the right side of the address bar, or open <strong>⋮ Menu → Cast, save, and share → Install page as app…</strong> (or <strong>Install NEXVIA School Bus Tracking…</strong>).
                </li>
                <li>
                  <strong>Windows Edge:</strong> Open <strong>⋯ Menu → Apps → Install this site as an app</strong>.
                </li>
                <li>
                  <strong>Android Chrome:</strong> Tap <strong>⋮ Menu → Add to Home screen → Install</strong> (or <strong>Install app</strong>).
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#0F2744] hover:bg-[#1E3A5F] text-white text-[13px] font-semibold"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
