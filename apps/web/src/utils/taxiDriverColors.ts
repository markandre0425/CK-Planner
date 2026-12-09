import { TaxiDriver, TaxiDriverColor } from '../types.js';

export interface DriverColorTheme {
  badge: string;
  dot: string;
  noteCard: string;
  noteAuthor: string;
}

export interface DriverColorOption {
  key: TaxiDriverColor;
  label: string;
  theme: DriverColorTheme;
}

const ADMIN_NEUTRAL_THEME: DriverColorTheme = {
  badge: 'bg-zinc-500/15 border-zinc-500/35 text-zinc-200',
  dot: 'bg-zinc-400',
  noteCard: 'bg-zinc-900/80 border-zinc-600/40 text-zinc-200',
  noteAuthor: 'text-zinc-300',
};

export const TAXI_DRIVER_COLOR_OPTIONS: readonly DriverColorOption[] = [
  {
    key: 'sky',
    label: 'Sky',
    theme: {
      badge: 'bg-sky-500/15 border-sky-500/35 text-sky-200',
      dot: 'bg-sky-400',
      noteCard: 'bg-sky-500/15 border-sky-500/35 text-sky-100',
      noteAuthor: 'text-sky-200',
    },
  },
  {
    key: 'emerald',
    label: 'Emerald',
    theme: {
      badge: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200',
      dot: 'bg-emerald-400',
      noteCard: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-100',
      noteAuthor: 'text-emerald-200',
    },
  },
  {
    key: 'violet',
    label: 'Violet',
    theme: {
      badge: 'bg-violet-500/15 border-violet-500/35 text-violet-200',
      dot: 'bg-violet-400',
      noteCard: 'bg-violet-500/15 border-violet-500/35 text-violet-100',
      noteAuthor: 'text-violet-200',
    },
  },
  {
    key: 'amber',
    label: 'Amber',
    theme: {
      badge: 'bg-amber-500/15 border-amber-500/35 text-amber-200',
      dot: 'bg-amber-400',
      noteCard: 'bg-amber-500/15 border-amber-500/35 text-amber-100',
      noteAuthor: 'text-amber-200',
    },
  },
  {
    key: 'cyan',
    label: 'Cyan',
    theme: {
      badge: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200',
      dot: 'bg-cyan-400',
      noteCard: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-100',
      noteAuthor: 'text-cyan-200',
    },
  },
  {
    key: 'fuchsia',
    label: 'Fuchsia',
    theme: {
      badge: 'bg-fuchsia-500/15 border-fuchsia-500/35 text-fuchsia-200',
      dot: 'bg-fuchsia-400',
      noteCard: 'bg-fuchsia-500/15 border-fuchsia-500/35 text-fuchsia-100',
      noteAuthor: 'text-fuchsia-200',
    },
  },
  {
    key: 'teal',
    label: 'Teal',
    theme: {
      badge: 'bg-teal-500/15 border-teal-500/35 text-teal-200',
      dot: 'bg-teal-400',
      noteCard: 'bg-teal-500/15 border-teal-500/35 text-teal-100',
      noteAuthor: 'text-teal-200',
    },
  },
  {
    key: 'orange',
    label: 'Orange',
    theme: {
      badge: 'bg-orange-500/15 border-orange-500/35 text-orange-200',
      dot: 'bg-orange-400',
      noteCard: 'bg-orange-500/15 border-orange-500/35 text-orange-100',
      noteAuthor: 'text-orange-200',
    },
  },
];

function hashDriverId(driverId: string): number {
  let hashValue = 0;
  for (let idx = 0; idx < driverId.length; idx += 1) {
    hashValue = (hashValue * 31 + driverId.charCodeAt(idx)) >>> 0;
  }
  return hashValue;
}

export function getDriverColor(
  driverId: string | null | undefined,
  drivers: TaxiDriver[]
): DriverColorTheme {
  if (!driverId) {
    return ADMIN_NEUTRAL_THEME;
  }

  const matchedDriver = drivers.find((driverItem) => driverItem.id === driverId);
  if (matchedDriver?.color) {
    const customOption = TAXI_DRIVER_COLOR_OPTIONS.find(
      (option) => option.key === matchedDriver.color
    );
    if (customOption) {
      return customOption.theme;
    }
  }

  const driverIndex = drivers.findIndex((driverItem) => driverItem.id === driverId);
  const paletteIndex =
    driverIndex >= 0
      ? driverIndex % TAXI_DRIVER_COLOR_OPTIONS.length
      : hashDriverId(driverId) % TAXI_DRIVER_COLOR_OPTIONS.length;
  return TAXI_DRIVER_COLOR_OPTIONS[paletteIndex].theme;
}
