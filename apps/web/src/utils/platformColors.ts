import { BookingPlatform } from '../types.js';

export interface PlatformVisualConfig {
  badgeBg: string;
  badgeText: string;
  dotColor: string;
  borderAccent: string;
  barColor: string;
  iconColor: string;
}

export function getPlatformVisualConfig(
  platform: BookingPlatform,
  isLight = false
): PlatformVisualConfig {
  if (isLight) {
    switch (platform) {
      case 'Airbnb':
        return {
          badgeBg: 'bg-rose-100',
          badgeText: 'text-rose-800',
          dotColor: 'bg-rose-500',
          borderAccent: 'border-rose-300',
          barColor: 'bg-rose-100 text-rose-900 border-l-2 border-rose-500',
          iconColor: 'text-rose-600',
        };
      case 'Facebook':
        return {
          badgeBg: 'bg-sky-100',
          badgeText: 'text-sky-800',
          dotColor: 'bg-sky-500',
          borderAccent: 'border-sky-300',
          barColor: 'bg-sky-100 text-sky-900 border-l-2 border-sky-500',
          iconColor: 'text-sky-600',
        };
      case 'Agoda':
        return {
          badgeBg: 'bg-amber-100',
          badgeText: 'text-amber-900',
          dotColor: 'bg-amber-500',
          borderAccent: 'border-amber-300',
          barColor: 'bg-amber-100 text-amber-950 border-l-2 border-amber-500',
          iconColor: 'text-amber-600',
        };
      case 'Booking.com':
        return {
          badgeBg: 'bg-violet-100',
          badgeText: 'text-violet-800',
          dotColor: 'bg-violet-500',
          borderAccent: 'border-violet-300',
          barColor: 'bg-violet-100 text-violet-900 border-l-2 border-violet-500',
          iconColor: 'text-violet-600',
        };
      case 'Walk-in':
        return {
          badgeBg: 'bg-emerald-100',
          badgeText: 'text-emerald-800',
          dotColor: 'bg-emerald-500',
          borderAccent: 'border-emerald-300',
          barColor: 'bg-emerald-100 text-emerald-900 border-l-2 border-emerald-600',
          iconColor: 'text-emerald-600',
        };
      case 'Direct':
      default:
        return {
          badgeBg: 'bg-zinc-200',
          badgeText: 'text-zinc-800',
          dotColor: 'bg-zinc-500',
          borderAccent: 'border-zinc-300',
          barColor: 'bg-zinc-200 text-zinc-900 border-l-2 border-zinc-500',
          iconColor: 'text-zinc-700',
        };
    }
  }

  switch (platform) {
    case 'Airbnb':
      return {
        badgeBg: 'bg-rose-500/10',
        badgeText: 'text-rose-300',
        dotColor: 'bg-rose-400',
        borderAccent: 'border-rose-500/30',
        barColor: 'bg-rose-500/15 text-rose-200 border-l-2 border-rose-400',
        iconColor: 'text-rose-400',
      };
    case 'Facebook':
      return {
        badgeBg: 'bg-sky-500/10',
        badgeText: 'text-sky-300',
        dotColor: 'bg-sky-400',
        borderAccent: 'border-sky-500/30',
        barColor: 'bg-sky-500/15 text-sky-200 border-l-2 border-sky-400',
        iconColor: 'text-sky-400',
      };
    case 'Agoda':
      return {
        badgeBg: 'bg-amber-500/10',
        badgeText: 'text-amber-300',
        dotColor: 'bg-amber-400',
        borderAccent: 'border-amber-500/30',
        barColor: 'bg-amber-500/15 text-amber-200 border-l-2 border-amber-400',
        iconColor: 'text-amber-400',
      };
    case 'Booking.com':
      return {
        badgeBg: 'bg-violet-500/10',
        badgeText: 'text-violet-300',
        dotColor: 'bg-violet-400',
        borderAccent: 'border-violet-500/30',
        barColor: 'bg-violet-500/15 text-violet-200 border-l-2 border-violet-400',
        iconColor: 'text-violet-400',
      };
    case 'Walk-in':
      return {
        badgeBg: 'bg-emerald-500/10',
        badgeText: 'text-emerald-300',
        dotColor: 'bg-emerald-400',
        borderAccent: 'border-emerald-500/30',
        barColor: 'bg-emerald-500/15 text-emerald-200 border-l-2 border-emerald-400',
        iconColor: 'text-emerald-400',
      };
    case 'Direct':
    default:
      return {
        badgeBg: 'bg-zinc-200/10',
        badgeText: 'text-zinc-200',
        dotColor: 'bg-zinc-300',
        borderAccent: 'border-zinc-400/35',
        barColor: 'bg-zinc-200/15 text-zinc-100 border-l-2 border-zinc-300',
        iconColor: 'text-zinc-200',
      };
  }
}
