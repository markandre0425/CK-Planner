import { eachDayOfInterval, endOfMonth, format, startOfMonth } from 'date-fns';
import { TaxiDayEntry, TaxiExpense } from '../types.js';
import { getDayBoundaryShort, isWednesdayIso } from '../components/TaxiCashbondPanel.js';

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function toCsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(',');
}

export interface TaxiCsvExportOptions {
  displayMonth: Date;
  days: TaxiDayEntry[];
  expenses: TaxiExpense[];
}

export function buildTaxiMonthlyCsv({
  displayMonth,
  days,
  expenses,
}: TaxiCsvExportOptions): string {
  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMMM yyyy');
  const monthDays = eachDayOfInterval({ start: monthStart, end: monthEnd });

  const daysByDate = new Map<string, TaxiDayEntry>();
  for (const day of days) {
    if (day.date.startsWith(monthPrefix)) {
      daysByDate.set(day.date, day);
    }
  }

  const monthExpenses = expenses
    .filter((exp) => exp.date.startsWith(monthPrefix))
    .sort((a, b) => a.date.localeCompare(b.date));

  const expensesByDate = new Map<string, TaxiExpense[]>();
  for (const exp of monthExpenses) {
    const list = expensesByDate.get(exp.date);
    if (list) list.push(exp);
    else expensesByDate.set(exp.date, [exp]);
  }

  let totalBoundary = 0;
  let totalExpectedBoundary = 0;
  let totalShort = 0;
  let totalCashbond = 0;
  let totalDailyExpenses = 0;
  let activeDaysCount = 0;

  const lines: string[] = [];
  lines.push(toCsvRow([`CK-Planner Taxi Monthly Report — ${monthLabel}`]));
  lines.push('');
  let latestMonthOdometer: number | null = null;

  lines.push(
    toCsvRow([
      'Date',
      'Day',
      'Status',
      'Driver',
      'Boundary (PHP)',
      'Expected Boundary (PHP)',
      'Short (PHP)',
      'Short Settled',
      'Cashbond (PHP)',
      'Day Expenses (PHP)',
      'Odometer (km)',
      'Notes',
    ])
  );

  for (const dayDate of monthDays) {
    const iso = format(dayDate, 'yyyy-MM-dd');
    const dayName = format(dayDate, 'EEE');
    const isWed = isWednesdayIso(iso);
    const entry = daysByDate.get(iso) ?? null;
    const dayExps = expensesByDate.get(iso) ?? [];
    const dayExpTotal = dayExps.reduce((sum, e) => sum + Math.max(0, e.amount || 0), 0);

    const boundary = entry?.boundary ?? 0;
    const expected = entry?.expectedBoundary ?? 0;
    const shortAmount = entry ? getDayBoundaryShort(entry) : 0;
    const cashbond = entry?.cashbond ?? 0;

    if (!isWed && (entry?.driverName || boundary > 0 || cashbond > 0)) {
      activeDaysCount += 1;
    }

    totalBoundary += boundary;
    totalExpectedBoundary += expected;
    totalShort += shortAmount;
    totalCashbond += cashbond;
    totalDailyExpenses += dayExpTotal;

    const status = isWed
      ? 'Blocked (Wednesday)'
      : entry?.driverName || boundary > 0
      ? 'Active'
      : 'No Entry';

    const odometerVal =
      typeof entry?.odometerReading === 'number' && Number.isFinite(entry.odometerReading)
        ? entry.odometerReading
        : '';
    if (typeof odometerVal === 'number') {
      latestMonthOdometer = odometerVal;
    }

    const wedNotesText = (entry?.wednesdayNotes ?? [])
      .map((n) => `${n.driverName}: ${n.text}`)
      .join(' | ');
    const combinedNotes = [entry?.note?.trim(), wedNotesText]
      .filter(Boolean)
      .join(' | ');

    lines.push(
      toCsvRow([
        iso,
        dayName,
        status,
        entry?.driverName ?? '',
        boundary,
        expected,
        shortAmount,
        entry?.shortSettled ? 'Yes' : shortAmount > 0 ? 'No' : '',
        cashbond,
        dayExpTotal,
        odometerVal,
        combinedNotes,
      ])
    );
  }

  const netProfit = totalBoundary - totalDailyExpenses;

  lines.push('');
  lines.push(toCsvRow(['Monthly Summary']));
  lines.push(toCsvRow(['Active Driving Days', activeDaysCount]));
  lines.push(toCsvRow(['Total Boundary Income (PHP)', totalBoundary]));
  lines.push(toCsvRow(['Total Expected Boundary (PHP)', totalExpectedBoundary]));
  lines.push(toCsvRow(['Unsettled Boundary Short (PHP)', totalShort]));
  lines.push(toCsvRow(['Total Cashbond Collected (PHP)', totalCashbond]));
  lines.push(toCsvRow(['Total Expenses (PHP)', totalDailyExpenses]));
  lines.push(toCsvRow(['Net Profit (Boundary - Expenses) (PHP)', netProfit]));
  if (latestMonthOdometer !== null) {
    lines.push(toCsvRow(['Latest Odometer Reading (km)', latestMonthOdometer]));
  }

  if (monthExpenses.length > 0) {
    lines.push('');
    lines.push(toCsvRow(['Itemized Expenses']));
    lines.push(toCsvRow(['Date', 'Category', 'Description', 'Amount (PHP)']));
    for (const exp of monthExpenses) {
      lines.push(toCsvRow([exp.date, exp.category, exp.description, exp.amount]));
    }
  }

  return lines.join('\r\n');
}

export function downloadTaxiMonthlyCsv(options: TaxiCsvExportOptions): string {
  const csvContent = buildTaxiMonthlyCsv(options);
  const filename = `ck-taxi-${format(options.displayMonth, 'yyyy-MM')}.csv`;
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
