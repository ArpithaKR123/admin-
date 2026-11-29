import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'parent' | 'login';
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  label = 'Install App',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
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
                    Works for both Admin Console &amp; Parent Portal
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
                  Open the app directly in its own <strong>Chrome / Edge</strong> browser tab (outside any preview frame).
                </li>
                <li>
                  On Android, tap the <strong>⋮ Menu</strong> and select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </li>
                <li>
                  On Desktop, click the <strong>Install icon</strong> in the browser address bar or use <strong>Install App</strong> here.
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
