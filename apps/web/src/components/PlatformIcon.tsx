import React from 'react';
import { BookingPlatform } from '../types.js';

interface PlatformIconProps {
  platform: BookingPlatform;
  className?: string;
}

export const PlatformIcon: React.FC<PlatformIconProps> = ({
  platform,
  className = 'w-4 h-4 shrink-0',
}) => {
  switch (platform) {
    case 'Airbnb':
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3.2c-1.4 0-2.5 1.1-3.3 2.7L5.1 13.4c-1.3 2.7-.2 5.4 2.1 6.3 1.7.7 3.6-.1 4.8-1.6 1.2 1.5 3.1 2.3 4.8 1.6 2.3-.9 3.4-3.6 2.1-6.3L15.3 5.9C14.5 4.3 13.4 3.2 12 3.2Z" />
          <circle cx="12" cy="14.2" r="2.1" />
        </svg>
      );
    case 'Facebook':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2.5A9.5 9.5 0 0 0 10.5 21.4v-6.7H8.1V12h2.4V9.9c0-2.4 1.4-3.7 3.6-3.7 1 0 2.1.2 2.1.2v2.3H15c-1.2 0-1.6.7-1.6 1.5V12h2.7l-.4 2.7h-2.3v6.7A9.5 9.5 0 0 0 12 2.5Z" />
        </svg>
      );
    case 'Agoda':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <circle cx="6.2" cy="14.5" r="2.3" fill="#ef4444" />
          <circle cx="9.2" cy="9.2" r="2.3" fill="#f59e0b" />
          <circle cx="14.8" cy="9.2" r="2.3" fill="#22c55e" />
          <circle cx="17.8" cy="14.5" r="2.3" fill="#38bdf8" />
          <circle cx="12" cy="16.8" r="2.3" fill="#a855f7" />
        </svg>
      );
    case 'Booking.com':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2.5" y="2.5" width="19" height="19" rx="4.5" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8.5 7.4h3.7c1.6 0 2.6.8 2.6 2.1 0 .9-.5 1.6-1.3 1.9 1 .3 1.7 1.1 1.7 2.2 0 1.5-1.1 2.4-2.9 2.4H8.5V7.4Zm1.9 3.4h1.6c.7 0 1.1-.4 1.1-1s-.4-1-1.1-1h-1.6v2Zm0 3.8h1.8c.8 0 1.3-.4 1.3-1.1s-.5-1.1-1.3-1.1h-1.8v2.2Z" fill="currentColor" />
          <circle cx="17.5" cy="15.7" r="1.2" fill="#38bdf8" />
        </svg>
      );
    case 'Walk-in':
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M13 4h3a2 2 0 0 1 2 2v14" />
          <path d="M2 20h3" />
          <path d="M13 20h9" />
          <path d="M10 12v.01" />
          <path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z" />
        </svg>
      );
    case 'Direct':
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          className={className}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z" />
        </svg>
      );
  }
};
