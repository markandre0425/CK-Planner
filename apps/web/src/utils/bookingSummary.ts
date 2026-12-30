import {
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  parseISO,
  startOfMonth,
} from 'date-fns';

export const DEFAULT_UNIT_WIFI_PASSWORD = '224@CKtransientinn';
export const DEFAULT_UNIT_LOCKBOX_PIN = '2424';
export const DEFAULT_PUBLIC_BOOTH_ORIGIN = 'https://cktransientinn.tech';

export interface GuestSummaryInput {
  who: string;
  when: string;
  untilWhen: string;
  amount?: number;
  dp?: number;
  notes?: string;
  wifiPassword?: string;
  includeLockboxPin?: boolean;
  lockboxPin?: string;
  boothUrl?: string;
  boothPin?: string;
  nowMs?: number;
}

export interface MonthlyOpenDatesInput {
  displayMonth: Date;
  bookings: Array<{
    when: string;
    untilWhen: string;
    status: string;
  }>;
  weekdayRate?: number;
  weekendRate?: number;
  todayIso?: string;
}

function formatReadableDate(iso: string): string {
  try {
    return format(parseISO(iso), 'MMM d, yyyy');
  } catch {
    return iso;
  }
}

export function formatDurationShort(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  return `${days}d ${hours}h ${mins}m`;
}

export interface StayBoothTiming {
  checkInAtMs: number;
  checkOutAtMs: number;
  graceEndsAtMs: number;
  graceEndLabel: string;
  remainingLabel: string;
  isExpired: boolean;
}

export function computeStayBoothTiming(
  whenIso: string,
  untilWhenIso: string,
  nowMs = Date.now()
): StayBoothTiming {
  const checkInAtMs = Date.parse(`${whenIso.trim()}T14:00:00+08:00`);
  const checkOutAtMs = Date.parse(`${untilWhenIso.trim()}T11:00:00+08:00`);
  const graceEndsAtMs = Number.isFinite(checkOutAtMs)
    ? checkOutAtMs + 72 * 60 * 60 * 1000
    : 0;

  let graceEndLabel = untilWhenIso;
  if (Number.isFinite(graceEndsAtMs) && graceEndsAtMs > 0) {
    // Format in fixed UTC+8 regardless of viewer timezone
    const phDate = new Date(graceEndsAtMs + 8 * 60 * 60 * 1000);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    graceEndLabel = `${months[phDate.getUTCMonth()]} ${phDate.getUTCDate()}, ${phDate.getUTCFullYear()}, 11:00 AM`;
  }

  if (!Number.isFinite(checkInAtMs) || !Number.isFinite(graceEndsAtMs) || graceEndsAtMs <= checkInAtMs) {
    return {
      checkInAtMs: 0,
      checkOutAtMs: 0,
      graceEndsAtMs: 0,
      graceEndLabel,
      remainingLabel: 'expired',
      isExpired: true,
    };
  }

  if (nowMs < checkInAtMs) {
    const opensIn = formatDurationShort(checkInAtMs - nowMs);
    const total = formatDurationShort(graceEndsAtMs - checkInAtMs);
    return {
      checkInAtMs,
      checkOutAtMs,
      graceEndsAtMs,
      graceEndLabel,
      remainingLabel: `opens in ${opensIn} (${total} total access)`,
      isExpired: false,
    };
  }
  if (nowMs < checkOutAtMs) {
    return {
      checkInAtMs,
      checkOutAtMs,
      graceEndsAtMs,
      graceEndLabel,
      remainingLabel: `${formatDurationShort(graceEndsAtMs - nowMs)} remaining`,
      isExpired: false,
    };
  }
  if (nowMs < graceEndsAtMs) {
    return {
      checkInAtMs,
      checkOutAtMs,
      graceEndsAtMs,
      graceEndLabel,
      remainingLabel: `${formatDurationShort(graceEndsAtMs - nowMs)} remaining (download-only)`,
      isExpired: false,
    };
  }
  return {
    checkInAtMs,
    checkOutAtMs,
    graceEndsAtMs,
    graceEndLabel,
    remainingLabel: 'expired',
    isExpired: true,
  };
}

export function formatGuestCheckInSummary(booking: GuestSummaryInput): string {
  let nights = 1;
  try {
    nights = Math.max(1, differenceInCalendarDays(parseISO(booking.untilWhen), parseISO(booking.when)));
  } catch {
    nights = 1;
  }

  const totalRate = Math.max(0, booking.amount ?? 0);
  const downpayment = Math.max(0, booking.dp ?? 0);
  const balance = Math.max(0, Math.round((totalRate - downpayment) * 100) / 100);

  const lines = [
    'CK Transient Inn — Unit 4-224 (Baguio City)',
    'Booking Confirmation',
    '',
    `Guest: ${booking.who.trim() || 'Guest'}`,
    `Check-in: ${formatReadableDate(booking.when)} (2:00 PM)`,
    `Check-out: ${formatReadableDate(booking.untilWhen)} (11:00 AM)`,
    `Stay: ${nights} ${nights === 1 ? 'night' : 'nights'}`,
  ];

  if (totalRate > 0) {
    lines.push(`Total Rate: ₱${totalRate.toLocaleString('en-US')}`);
    if (downpayment > 0) {
      lines.push(`Downpayment Paid: ₱${downpayment.toLocaleString('en-US')}`);
    }
    if (balance > 0) {
      lines.push(`Remaining Balance: ₱${balance.toLocaleString('en-US')} (due upon check-in)`);
    } else {
      lines.push('Payment Status: Fully Paid');
    }
  }

  if (booking.notes?.trim()) {
    lines.push(`Notes: ${booking.notes.trim()}`);
  }

  if (booking.includeLockboxPin) {
    const effectiveLockbox = booking.lockboxPin?.trim() || DEFAULT_UNIT_LOCKBOX_PIN;
    lines.push('');
    lines.push(`Self Check-in Lockbox PIN: ${effectiveLockbox}`);
  }

  const effectiveWifiPassword = booking.wifiPassword?.trim() || DEFAULT_UNIT_WIFI_PASSWORD;
  lines.push('');
  lines.push(`Wi-Fi Password: ${effectiveWifiPassword}`);

  if (booking.boothUrl || booking.boothPin) {
    const timing = computeStayBoothTiming(booking.when, booking.untilWhen, booking.nowMs);
    lines.push('');
    lines.push('Stay Photo Booth (Free Guest Perk):');
    if (booking.boothUrl) {
      lines.push(`• Open Booth & Group Album: ${booking.boothUrl}`);
    }
    if (booking.boothPin) {
      lines.push(`• Unit 4-224 Wall QR Booth PIN: ${booking.boothPin}`);
    }
    lines.push(
      `• Active: Check-in (${formatReadableDate(booking.when)}, 2:00 PM) → Check-out + 3 days (${timing.graceEndLabel}) — ${timing.remainingLabel}`
    );
  }

  return lines.join('\n');
}

export function formatGuestBoothInvite(booking: GuestSummaryInput): string {
  const timing = computeStayBoothTiming(booking.when, booking.untilWhen, booking.nowMs);
  const lines = ['Welcome to CK Transient Inn — Unit 4-224!'];

  if (booking.includeLockboxPin) {
    const effectiveLockbox = booking.lockboxPin?.trim() || DEFAULT_UNIT_LOCKBOX_PIN;
    lines.push('');
    lines.push(`Self Check-in Lockbox PIN: ${effectiveLockbox}`);
  }

  lines.push('');
  lines.push('We unlocked your private Baguio Stay Photo Booth & shared group album:');
  if (booking.boothUrl) {
    lines.push(booking.boothUrl);
  }
  if (booking.boothPin) {
    lines.push(
      `Or scan the tabletop QR inside the unit (${DEFAULT_PUBLIC_BOOTH_ORIGIN.replace(/^https?:\/\//, '')}/booth) and enter Booth PIN: ${booking.boothPin}`
    );
  }
  lines.push('');
  lines.push(
    `Active from check-in until check-out + 3 days (${timing.graceEndLabel}) — ${timing.remainingLabel}.`
  );
  return lines.join('\n');
}

export function formatMonthlyOpenDatesReply({
  displayMonth,
  bookings,
  weekdayRate = 1500,
  weekendRate = 1800,
  todayIso = format(new Date(), 'yyyy-MM-dd'),
}: MonthlyOpenDatesInput): string {
  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const monthDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const monthLabel = format(displayMonth, 'MMMM yyyy');
  const shortMonth = format(displayMonth, 'MMM');
  const viewingMonthPrefix = format(displayMonth, 'yyyy-MM');
  const currentMonthPrefix = todayIso.slice(0, 7);

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const isOccupiedNight = (dayIso: string) =>
    activeBookings.some((b) => dayIso >= b.when && dayIso < b.untilWhen);

  const openDays: number[] = [];
  for (const day of monthDays) {
    const dayIso = format(day, 'yyyy-MM-dd');
    if (viewingMonthPrefix === currentMonthPrefix && dayIso < todayIso) {
      continue;
    }
    if (!isOccupiedNight(dayIso)) {
      openDays.push(day.getDate());
    }
  }

  const ranges: string[] = [];
  let idx = 0;
  while (idx < openDays.length) {
    const rangeStart = openDays[idx];
    let rangeEnd = rangeStart;
    while (idx + 1 < openDays.length && openDays[idx + 1] === rangeEnd + 1) {
      idx += 1;
      rangeEnd = openDays[idx];
    }
    ranges.push(
      rangeStart === rangeEnd
        ? `${shortMonth} ${rangeStart}`
        : `${shortMonth} ${rangeStart}–${rangeEnd}`
    );
    idx += 1;
  }

  const lines = ['CK Transient Inn — Unit 4-224 (Baguio City)'];

  if (ranges.length === 0) {
    lines.push(`${monthLabel} is currently fully booked.`);
  } else {
    lines.push(`Available Dates for ${monthLabel}:`);
    lines.push(`• ${ranges.join(', ')}`);
  }

  lines.push('');
  lines.push('Rates:');
  if (weekdayRate === weekendRate) {
    lines.push(`• Flat Rate: ₱${Math.max(0, weekdayRate).toLocaleString('en-US')} / night`);
  } else {
    lines.push(`• Weekday: ₱${Math.max(0, weekdayRate).toLocaleString('en-US')} / night`);
    lines.push(`• Weekend / Peak: ₱${Math.max(0, weekendRate).toLocaleString('en-US')} / night`);
  }
  lines.push('• Check-in: 2:00 PM | Check-out: 11:00 AM');
  lines.push('');
  lines.push('Message us with your preferred dates to reserve!');

  return lines.join('\n');
}
