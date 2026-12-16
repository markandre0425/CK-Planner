import { eachDayOfInterval, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { TaxiDayEntry, TaxiDriver, TaxiExpense, TaxiPettyCashEntry } from '../types.js';
import {
  computeDriverCashbond,
  getDayBoundaryShort,
  isWednesdayIso,
} from '../components/TaxiCashbondPanel.js';
import { computePettyCashSummary } from '../components/TaxiPettyCashPanel.js';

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
  pettyCash?: TaxiPettyCashEntry[];
}

export function buildTaxiMonthlyCsv({
  displayMonth,
  days,
  expenses,
  pettyCash,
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
    .filter(
      (exp) =>
        exp.status !== 'pending' &&
        exp.status !== 'rejected' &&
        exp.date.startsWith(monthPrefix)
    )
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
    const checklistSummary = (() => {
      const checklist = entry?.wednesdayChecklist;
      if (!checklist) return '';
      const labels: Array<[keyof typeof checklist, string]> = [
        ['oil', 'Oil'],
        ['coolant', 'Coolant'],
        ['tires', 'Tires'],
        ['brakes', 'Brakes'],
        ['lightsAc', 'Lights/AC'],
      ];
      let okCount = 0;
      const issues: string[] = [];
      for (const [key, label] of labels) {
        if (checklist[key] === 'ok') okCount += 1;
        else if (checklist[key] === 'issue') issues.push(label);
      }
      if (okCount === 0 && issues.length === 0) return '';
      if (issues.length === 0) return `Checklist: ${okCount}/5 OK`;
      return `Checklist: ${okCount} OK, Issue: ${issues.join(', ')}`;
    })();
    const combinedNotes = [entry?.note?.trim(), checklistSummary, wedNotesText]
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
  if (pettyCash) {
    const pcSummary = computePettyCashSummary(pettyCash, expenses);
    lines.push(toCsvRow(['Petty Cash Balance (PHP)', pcSummary.balance]));
  }
  if (latestMonthOdometer !== null) {
    lines.push(toCsvRow(['Latest Odometer Reading (km)', latestMonthOdometer]));
  }

  if (monthExpenses.length > 0) {
    lines.push('');
    lines.push(toCsvRow(['Itemized Expenses']));
    lines.push(toCsvRow(['Date', 'Category', 'Payment Source', 'Description', 'Amount (PHP)']));
    for (const exp of monthExpenses) {
      lines.push(
        toCsvRow([
          exp.date,
          exp.category,
          exp.paymentSource === 'petty_cash' ? 'Petty Cash' : 'Owner',
          exp.description,
          exp.amount,
        ])
      );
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

export interface DriverCsvExportOptions {
  driver: TaxiDriver;
  days: TaxiDayEntry[];
  displayMonth: Date;
}

export function buildDriverMonthlyCsv({
  driver,
  days,
  displayMonth,
}: DriverCsvExportOptions): string {
  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMMM yyyy');
  const summary = computeDriverCashbond(driver, days);

  const driverMonthDays = days
    .filter(
      (day) =>
        !isWednesdayIso(day.date) &&
        day.driverId === driver.id &&
        day.date.startsWith(monthPrefix)
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  let monthBoundary = 0;
  let monthExpected = 0;
  let monthCashbond = 0;
  let monthShort = 0;

  const lines: string[] = [];
  lines.push(toCsvRow([`CK-Planner Taxi Driver Statement — ${driver.name} (${monthLabel})`]));
  lines.push('');
  lines.push(
    toCsvRow([
      'Date',
      'Day',
      'Boundary (PHP)',
      'Expected Boundary (PHP)',
      'Short (PHP)',
      'Short Settled',
      'Cashbond (PHP)',
      'Notes',
    ])
  );

  for (const entry of driverMonthDays) {
    const boundary = Math.max(0, entry.boundary || 0);
    const expected = Math.max(0, entry.expectedBoundary || 0);
    const shortAmount = getDayBoundaryShort(entry);
    const cashbond = Math.max(0, entry.cashbond || 0);

    monthBoundary += boundary;
    monthExpected += expected;
    monthCashbond += cashbond;
    monthShort += shortAmount;

    let dayName = '';
    try {
      dayName = format(parseISO(entry.date), 'EEE');
    } catch {
      dayName = '';
    }

    lines.push(
      toCsvRow([
        entry.date,
        dayName,
        boundary,
        expected,
        shortAmount,
        entry.shortSettled ? 'Yes' : shortAmount > 0 ? 'No' : '',
        cashbond,
        entry.note?.trim() ?? '',
      ])
    );
  }

  lines.push('');
  lines.push(toCsvRow([`Monthly Summary (${monthLabel})`]));
  lines.push(toCsvRow(['Days Driven', driverMonthDays.length]));
  lines.push(toCsvRow(['Total Boundary (PHP)', Math.round(monthBoundary * 100) / 100]));
  lines.push(toCsvRow(['Total Expected Boundary (PHP)', Math.round(monthExpected * 100) / 100]));
  lines.push(toCsvRow(['Total Cashbond Earned (PHP)', Math.round(monthCashbond * 100) / 100]));
  lines.push(toCsvRow(['Unsettled Month Short (PHP)', Math.round(monthShort * 100) / 100]));

  lines.push('');
  lines.push(toCsvRow(['All-Time Cashbond Ledger']));
  lines.push(toCsvRow(['Total Days Driven', summary.daysDriven]));
  lines.push(toCsvRow(['Starting Bond (PHP)', driver.initialCashbond || 0]));
  lines.push(toCsvRow(['Total Cashbond Earned (PHP)', summary.earned]));
  lines.push(toCsvRow(['Total Deductions (PHP)', summary.deducted]));
  lines.push(toCsvRow(['Total Refunds Released (PHP)', summary.refunded]));
  lines.push(toCsvRow(['Current Cashbond Balance (PHP)', summary.balance]));
  if (driver.cashbondCap && driver.cashbondCap > 0) {
    lines.push(toCsvRow(['Bond Cap (PHP)', driver.cashbondCap]));
  }
  lines.push(toCsvRow(['Total Unsettled Short (PHP)', summary.unsettledShort]));

  const deductions = driver.deductions ?? [];
  if (deductions.length > 0) {
    lines.push('');
    lines.push(toCsvRow(['Deduction & Refund History']));
    lines.push(toCsvRow(['Date', 'Type', 'Reason', 'Amount (PHP)']));
    for (const item of deductions) {
      lines.push(
        toCsvRow([
          item.date,
          item.type === 'refund' ? 'Refund' : 'Deduction',
          item.reason,
          item.amount,
        ])
      );
    }
  }

  return lines.join('\r\n');
}

export function downloadDriverMonthlyCsv(options: DriverCsvExportOptions): string {
  const csvContent = buildDriverMonthlyCsv(options);
  const slug =
    options.driver.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'driver';
  const filename = `ck-taxi-${slug}-${format(options.displayMonth, 'yyyy-MM')}.csv`;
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
