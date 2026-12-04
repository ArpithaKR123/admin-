import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'header' | 'parent' | 'compact';
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { isDark, toggleTheme } = useTheme();
  const tooltipText = isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  const baseClasses =
    variant === 'parent'
      ? 'group relative inline-flex items-center justify-center w-9 h-9 rounded-xl border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container shadow-xs transition-colors duration-300 shrink-0'
      : variant === 'compact'
      ? 'group relative inline-flex items-center justify-center w-8 h-8 rounded-md border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container transition-colors duration-300 shrink-0'
      : 'group relative inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-md border border-light-outline-variant bg-light-surface text-light-on-surface hover:bg-light-surface-container hover:border-light-primary/50 text-[12px] font-semibold shadow-2xs transition-colors duration-300 shrink-0';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={tooltipText}
      aria-label={tooltipText}
      aria-pressed={isDark}
      className={`${baseClasses} ${className}`}
    >
      <span className="relative w-4 h-4 flex items-center justify-center">
        {isDark ? (
          <Sun className="w-4 h-4 text-amber-400 transition-transform duration-300 rotate-0 scale-100" />
        ) : (
          <Moon className="w-4 h-4 text-[#2563EB] transition-transform duration-300 rotate-0 scale-100" />
        )}
      </span>
      {variant === 'header' && (
        <span className="hidden md:inline whitespace-nowrap">
          {isDark ? 'Light' : 'Dark'}
        </span>
      )}
      <span
        role="tooltip"
        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 hidden sm:block absolute top-full right-0 mt-2 px-2.5 py-1 rounded bg-[#172033] dark:bg-[#F9FAFB] text-[#FFFFFF] dark:text-[#172033] text-[11px] font-semibold whitespace-nowrap shadow-lg z-50"
      >
        {tooltipText}
      </span>
    </button>
  );
};
