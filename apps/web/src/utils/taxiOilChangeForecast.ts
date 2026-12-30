import { addDays, differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';

export interface OdometerReadingPoint {
  date: string;
  reading: number;
}

export interface OilChangeForecast {
  lastPmsOdometer: number;
  pmsIntervalKm: number;
  nextDueKm: number;
  currentOdometer: number;
  currentOdometerDate: string;
  kmSinceLastPms: number;
  remainingKm: number;
  progressPct: number;
  tone: 'ok' | 'soon' | 'overdue';
  avgKmPerDay: number | null;
  avgKmPerWeek: number | null;
  estimatedDateIso: string | null;
  daysUntilDue: number | null;
  readingsUsed: number;
}

export interface ComputeOilChangeForecastInput {
  readings: OdometerReadingPoint[];
  latestOdometer?: { date: string; reading: number } | null;
  lastPmsOdometer: number | null | undefined;
  pmsIntervalKm: number | null | undefined;
  today?: Date;
}

export function computeOilChangeForecast(
  input: ComputeOilChangeForecastInput
): OilChangeForecast | null {
  const { readings, latestOdometer, lastPmsOdometer, pmsIntervalKm, today = new Date() } = input;

  if (
    lastPmsOdometer === null ||
    lastPmsOdometer === undefined ||
    !Number.isFinite(lastPmsOdometer) ||
    !pmsIntervalKm ||
    !Number.isFinite(pmsIntervalKm) ||
    pmsIntervalKm <= 0
  ) {
    return null;
  }

  const sortedReadings = readings
    .filter(
      (point) =>
        Boolean(point.date) &&
        typeof point.reading === 'number' &&
        Number.isFinite(point.reading)
    )
    .sort((left, right) => left.date.localeCompare(right.date));

  const latestPoint =
    latestOdometer ??
    (sortedReadings.length > 0 ? sortedReadings[sortedReadings.length - 1] : null);

  if (!latestPoint) {
    return null;
  }

  const nextDueKm = Math.round(lastPmsOdometer + pmsIntervalKm);
  const kmSinceLastPms = Math.max(0, Math.round(latestPoint.reading - lastPmsOdometer));
  const remainingKm = Math.round(nextDueKm - latestPoint.reading);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((kmSinceLastPms / pmsIntervalKm) * 100))
  );

  // Use up to the last 5 odometer logs (~1 month of Wednesdays) for current driving pace
  const recentWindow = sortedReadings.slice(-5);
  let avgKmPerDay: number | null = null;
  let avgKmPerWeek: number | null = null;
  let estimatedDateIso: string | null = null;
  let daysUntilDue: number | null = null;

  if (recentWindow.length >= 2) {
    const oldest = recentWindow[0];
    const newest = recentWindow[recentWindow.length - 1];
    const elapsedKm = newest.reading - oldest.reading;
    const elapsedDays = differenceInCalendarDays(parseISO(newest.date), parseISO(oldest.date));

    if (elapsedKm > 0 && elapsedDays > 0) {
      avgKmPerDay = Math.round((elapsedKm / elapsedDays) * 10) / 10;
      avgKmPerWeek = Math.round((elapsedKm / elapsedDays) * 7);

      if (remainingKm <= 0) {
        estimatedDateIso = latestPoint.date;
        daysUntilDue = 0;
      } else {
        const daysFromLatest = Math.ceil(remainingKm / (elapsedKm / elapsedDays));
        const projectedDate = addDays(parseISO(latestPoint.date), daysFromLatest);
        estimatedDateIso = format(projectedDate, 'yyyy-MM-dd');
        daysUntilDue = differenceInCalendarDays(projectedDate, startOfDay(today));
      }
    }
  }

  const tone: 'ok' | 'soon' | 'overdue' =
    remainingKm <= 0
      ? 'overdue'
      : remainingKm <= 500 || (daysUntilDue !== null && daysUntilDue <= 10)
      ? 'soon'
      : 'ok';

  return {
    lastPmsOdometer,
    pmsIntervalKm,
    nextDueKm,
    currentOdometer: latestPoint.reading,
    currentOdometerDate: latestPoint.date,
    kmSinceLastPms,
    remainingKm,
    progressPct,
    tone,
    avgKmPerDay,
    avgKmPerWeek,
    estimatedDateIso,
    daysUntilDue,
    readingsUsed: recentWindow.length,
  };
}

export function formatOilChangeEta(forecast: OilChangeForecast): string {
  if (forecast.remainingKm <= 0) {
    return `Overdue by ${Math.abs(forecast.remainingKm).toLocaleString('en-PH')} km`;
  }
  if (forecast.estimatedDateIso && forecast.daysUntilDue !== null) {
    const dateLabel = format(parseISO(forecast.estimatedDateIso), 'MMM d');
    if (forecast.daysUntilDue <= 0) {
      return `Est. due now (${forecast.remainingKm.toLocaleString('en-PH')} km left)`;
    }
    return `Est. ${dateLabel} (~${forecast.daysUntilDue}d · ${forecast.remainingKm.toLocaleString('en-PH')} km left)`;
  }
  return `At ${forecast.nextDueKm.toLocaleString('en-PH')} km (${forecast.remainingKm.toLocaleString('en-PH')} km left)`;
}
