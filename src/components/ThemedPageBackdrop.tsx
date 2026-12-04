import React from 'react';
import { useTheme } from '../context/ThemeContext';
import lightSkyBg from '../assets/images/light_sky_bg_1796356969755.jpg';
import darkTwilightBg from '../assets/images/dark_twilight_bg_1796356969570.jpg';

export const ThemedPageBackdrop: React.FC = () => {
  const { isDark } = useTheme();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      <img
        src={lightSkyBg}
        alt=""
        className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-300 ${
          isDark ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <img
        src={darkTwilightBg}
        alt=""
        className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-300 ${
          isDark ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <div
        className={`absolute inset-0 transition-colors duration-300 ${
          isDark
            ? 'bg-gradient-to-b from-[#0B1120]/60 via-[#0F172A]/45 to-[#0B1120]/70'
            : 'bg-gradient-to-b from-white/50 via-white/25 to-white/45'
        }`}
      />
    </div>
  );
};
