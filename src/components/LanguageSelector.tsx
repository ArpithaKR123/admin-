import React from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGE_OPTIONS, SupportedLanguage, useLanguage } from '../context/LanguageContext';

interface LanguageSelectorProps {
  variant?: 'header' | 'parent-pill' | 'card';
  className?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { language, setLanguage, t } = useLanguage();

  if (variant === 'card') {
    return (
      <div className={`flex flex-wrap gap-2 ${className}`}>
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => setLanguage(opt.code)}
              aria-pressed={active}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-[12.5px] font-semibold transition-colors flex items-center gap-1.5 ${
                active
                  ? 'bg-[#002550] text-white border-[#002550] shadow-xs'
                  : 'bg-white text-[#0B1C30] border-[#E2E8F0] hover:bg-[#EFF4FF] hover:border-[#BFDBFE]'
              }`}
            >
              <span>{opt.nativeName}</span>
              {opt.nativeName !== opt.englishName && (
                <span className={`text-[11px] ${active ? 'text-[#BFDBFE]' : 'text-[#64748B]'}`}>
                  ({opt.englishName})
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'parent-pill') {
    return (
      <label
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#DCE9FF] bg-[#F4F7FC] hover:bg-[#EFF4FF] text-[#002550] text-[12px] font-semibold cursor-pointer ${className}`}
      >
        <Languages className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
        <select
          aria-label={t('lang.label')}
          value={language}
          onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
          className="bg-transparent text-[12px] font-semibold text-[#002550] focus:outline-none cursor-pointer pr-1"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.nativeName}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <label
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant bg-white hover:bg-light-surface-container text-light-on-surface text-[12px] font-semibold cursor-pointer ${className}`}
      title={t('lang.label')}
    >
      <Languages className="w-3.5 h-3.5 text-light-secondary shrink-0" />
      <select
        aria-label={t('lang.label')}
        value={language}
        onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
        className="bg-transparent text-[12px] font-semibold text-light-on-surface focus:outline-none cursor-pointer pr-1"
      >
        {LANGUAGE_OPTIONS.map((opt) => (
          <option key={opt.code} value={opt.code}>
            {opt.nativeName}
          </option>
        ))}
      </select>
    </label>
  );
};
