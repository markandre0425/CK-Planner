import { BookingPlatform } from '../types.js';

export interface PlatformVisualConfig {
  badgeBg: string;
  badgeText: string;
  dotColor: string;
  borderAccent: string;
  barColor: string;
}

export function getPlatformVisualConfig(
  platform: BookingPlatform
): PlatformVisualConfig {
  switch (platform) {
    case 'Airbnb':
      return {
        badgeBg: 'bg-rose-500/15',
        badgeText: 'text-rose-400',
        dotColor: 'bg-rose-500',
        borderAccent: 'border-rose-500/40',
        barColor: 'bg-rose-500/90 text-white',
      };
    case 'Facebook':
      return {
        badgeBg: 'bg-blue-500/15',
        badgeText: 'text-blue-400',
        dotColor: 'bg-blue-500',
        borderAccent: 'border-blue-500/40',
        barColor: 'bg-blue-500/90 text-white',
      };
    case 'Agoda':
      return {
        badgeBg: 'bg-amber-500/15',
        badgeText: 'text-amber-400',
        dotColor: 'bg-amber-500',
        borderAccent: 'border-amber-500/40',
        barColor: 'bg-amber-500/90 text-white',
      };
    case 'Booking.com':
      return {
        badgeBg: 'bg-indigo-500/15',
        badgeText: 'text-indigo-400',
        dotColor: 'bg-indigo-500',
        borderAccent: 'border-indigo-500/40',
        barColor: 'bg-indigo-500/90 text-white',
      };
    case 'Walk-in':
      return {
        badgeBg: 'bg-emerald-500/15',
        badgeText: 'text-emerald-400',
        dotColor: 'bg-emerald-500',
        borderAccent: 'border-emerald-500/40',
        barColor: 'bg-emerald-500/90 text-white',
      };
    case 'Direct':
    default:
      return {
        badgeBg: 'bg-teal-500/15',
        badgeText: 'text-teal-400',
        dotColor: 'bg-teal-500',
        borderAccent: 'border-teal-500/40',
        barColor: 'bg-teal-500/90 text-white',
      };
  }
}
