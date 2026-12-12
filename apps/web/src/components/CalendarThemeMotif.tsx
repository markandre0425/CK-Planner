import React from 'react';
import { CalendarThemeId } from '../utils/calendarThemes.js';

interface CalendarThemeMotifProps {
  themeId: CalendarThemeId;
  className?: string;
}

export const CalendarThemeMotif: React.FC<CalendarThemeMotifProps> = ({
  themeId,
  className = 'text-zinc-400',
}) => {
  if (themeId === 'obsidian') {
    return null;
  }

  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className={`pointer-events-none select-none absolute top-0 right-2 w-36 h-36 opacity-[0.12] ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {(themeId === 'new-year' || themeId === 'celestial') && (
        <>
          <path d="M78 16v32M62 32h32M66.7 20.7l22.6 22.6M89.3 20.7L66.7 43.3" />
          <path d="M44 50v14M37 57h14" />
        </>
      )}
      {(themeId === 'panagbenga' || themeId === 'sakura' || themeId === 'botanical' || themeId === 'cottagecore') && (
        <>
          <circle cx="84" cy="36" r="7" />
          <circle cx="84" cy="19" r="9" />
          <circle cx="99" cy="28" r="9" />
          <circle cx="99" cy="45" r="9" />
          <circle cx="84" cy="53" r="9" />
          <circle cx="69" cy="45" r="9" />
          <circle cx="69" cy="28" r="9" />
        </>
      )}
      {(themeId === 'valentines' || themeId === 'pastel') && (
        <path d="M84 56S58 40 58 24a13 13 0 0 1 26-3 13 13 0 0 1 26 3c0 16-26 32-26 32Z" />
      )}
      {(themeId === 'summer' || themeId === 'coastal') && (
        <>
          <circle cx="86" cy="34" r="13" />
          <path d="M86 12v5M86 51v5M64 34h5M103 34h5M70 18l4 4M98 46l4 4M102 18l-4 4M74 46l-4 4" />
          <path d="M52 64c8-5 16-5 24 0s16 5 24 0 14-5 20 0" />
        </>
      )}
      {themeId === 'independence' && (
        <>
          <circle cx="86" cy="34" r="12" />
          <path d="M86 10v8M86 50v8M62 34h8M102 34h8M69 17l6 6M97 45l6 6M103 17l-6 6M75 45l-6 6" />
        </>
      )}
      {(themeId === 'baguio-pine' || themeId === 'winter') && (
        <>
          <path d="M84 14L68 34h10L64 52h12L60 70h48L92 52h12L90 34h10L84 14Z" />
          <path d="M84 70v14" />
        </>
      )}
      {(themeId === 'halloween' || themeId === 'autumn') && (
        <>
          <path d="M98 18a16 16 0 1 0 14 22 13 13 0 0 1-14-22Z" />
          <ellipse cx="72" cy="54" rx="18" ry="14" />
          <path d="M72 40c0-4 2-7 5-8M64 41c-3 7-3 19 0 26M80 41c3 7 3 19 0 26" />
        </>
      )}
      {themeId === 'christmas' && (
        <>
          <circle cx="84" cy="36" r="24" />
          <polygon points="84,15 90,30 105,30 93,39 97,54 84,45 71,54 75,39 63,30 78,30" />
          <path d="M76 60l-4 14M92 60l4 14" />
        </>
      )}
      {themeId === 'lavender' && (
        <>
          <path d="M84 78V24" />
          <ellipse cx="77" cy="36" rx="4" ry="7" transform="rotate(-25 77 36)" />
          <ellipse cx="91" cy="36" rx="4" ry="7" transform="rotate(25 91 36)" />
          <ellipse cx="77" cy="52" rx="4" ry="7" transform="rotate(-25 77 52)" />
          <ellipse cx="91" cy="52" rx="4" ry="7" transform="rotate(25 91 52)" />
        </>
      )}
      {(themeId === 'retro' || themeId === 'mocha' || themeId === 'academia') && (
        <>
          <rect x="64" y="20" width="38" height="38" rx="6" />
          <circle cx="83" cy="39" r="10" />
        </>
      )}
    </svg>
  );
};
