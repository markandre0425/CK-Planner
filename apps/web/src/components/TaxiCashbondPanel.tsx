import React, { useState } from 'react';
import { format, subMonths } from 'date-fns';
import {
  ArrowDownLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Lock,
  MinusCircle,
  Palette,
  Pencil,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { TaxiDayEntry, TaxiDeductionType, TaxiDriver, TaxiExpense, TaxiPettyCashEntry } from '../types.js';
import {
  addTaxiDeduction,
  deleteTaxiDeduction,
  saveTaxiDay,
  updateTaxiDriverCashbond,
  UnauthorizedError,
} from '../api.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';
import { downloadDriverMonthlyCsv } from '../utils/exportTaxiCsv.js';
import { TaxiDriverColorModal } from './TaxiDriverColorModal.js';
import { computePettyCashSummary } from './TaxiPettyCashPanel.js';

export function formatPhp(amount: number): string {
  const formatted = Math.abs(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-₱${formatted}` : `₱${formatted}`;
}

export function isWednesdayIso(dateIso: string): boolean {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return false;
  const [y, m, d] = parts;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 3;
}

export function getDayBoundaryShort(day: TaxiDayEntry): number {
  if (isWednesdayIso(day.date) || !day.driverId || day.shortSettled) {
    return 0;
  }
  const target = day.expectedBoundary ?? 0;
  if (target <= 0) return 0;
  return Math.max(0, Math.round((target - (day.boundary || 0)) * 100) / 100);
}

export interface DriverCashbondSummary {
  daysDriven: number;
  earned: number;
  deducted: number;
  refunded: number;
  balance: number;
  unsettledShort: number;
  capReached: boolean;
}

export function computeDriverCashbond(
  driver: TaxiDriver,
  days: TaxiDayEntry[]
): DriverCashbondSummary {
  const matchingDays = days.filter(
    (day) => !isWednesdayIso(day.date) && day.driverId === driver.id
  );
  const daysDriven = matchingDays.length;
  const earned = matchingDays.reduce((sum, d) => sum + Math.max(0, d.cashbond || 0), 0);
  const entries = driver.deductions || [];
  const deducted = entries
    .filter((d) => d.type !== 'refund')
    .reduce((sum, d) => sum + Math.max(0, d.amount || 0), 0);
  const refunded = entries
    .filter((d) => d.type === 'refund')
    .reduce((sum, d) => sum + Math.max(0, d.amount || 0), 0);
  const balance =
    Math.round(((driver.initialCashbond || 0) + earned - deducted - refunded) * 100) /
    100;
  const unsettledShort =
    Math.round(
      matchingDays.reduce((sum, d) => sum + getDayBoundaryShort(d), 0) * 100
    ) / 100;
  const capReached = Boolean(
    driver.cashbondCap && driver.cashbondCap > 0 && balance >= driver.cashbondCap
  );

  return {
    daysDriven,
    earned,
    deducted,
    refunded,
    balance,
    unsettledShort,
    capReached,
  };
}

interface TaxiCashbondPanelProps {
  readOnly?: boolean;
  drivers: TaxiDriver[];
  days: TaxiDayEntry[];
  expenses: TaxiExpense[];
  pettyCash?: TaxiPettyCashEntry[];
  pettyCashLowThreshold?: number;
  displayMonth: Date;
  selectedDriverId: string | 'all';
  isLoading: boolean;
  onStateChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiCashbondPanel: React.FC<TaxiCashbondPanelProps> = ({
  readOnly = false,
  drivers,
  days,
  expenses,
  pettyCash = [],
  pettyCashLowThreshold = 500,
  displayMonth,
  selectedDriverId,
  isLoading,
  onStateChanged,
  onUnauthorized,
}) => {
  const [deductingDriverId, setDeductingDriverId] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<TaxiDeductionType>('deduction');
  const [deductAmount, setDeductAmount] = useState('');
  const [deductDate, setDeductDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [deductReason, setDeductReason] = useState('');
  const [deductError, setDeductError] = useState<string | null>(null);
  const [isSavingDeduction, setIsSavingDeduction] = useState(false);

  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const [editingBondDriverId, setEditingBondDriverId] = useState<string | null>(null);
  const [editBondInput, setEditBondInput] = useState('');
  const [editCapInput, setEditCapInput] = useState('');
  const [editBondError, setEditBondError] = useState<string | null>(null);
  const [isSavingBond, setIsSavingBond] = useState(false);

  const [settlingDriverId, setSettlingDriverId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [colorPickerDriverId, setColorPickerDriverId] = useState<string | null>(null);
  const colorPickerDriver = colorPickerDriverId
    ? drivers.find((driverItem) => driverItem.id === colorPickerDriverId) ?? null
    : null;

  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMM');
  const monthYearLabel = format(displayMonth, 'MMMM yyyy');
  const prevMonthDate = subMonths(displayMonth, 1);
  const prevMonthPrefix = format(prevMonthDate, 'yyyy-MM');
  const prevMonthLabel = format(prevMonthDate, 'MMM');

  const filteredDays = days.filter(
    (day) =>
      !isWednesdayIso(day.date) &&
      (selectedDriverId === 'all' || day.driverId === selectedDriverId)
  );

  let monthIncome = 0;
  let monthLoggedDays = 0;
  let prevMonthIncome = 0;
  let totalIncome = 0;
  let totalLoggedDays = 0;

  for (const day of filteredDays) {
    const amount = Math.max(0, day.boundary || 0);
    if (amount > 0) {
      totalIncome += amount;
      totalLoggedDays += 1;
      if (day.date.startsWith(monthPrefix)) {
        monthIncome += amount;
        monthLoggedDays += 1;
      } else if (day.date.startsWith(prevMonthPrefix)) {
        prevMonthIncome += amount;
      }
    }
  }

  let monthExpenses = 0;
  let monthPettyCashExpenses = 0;
  let monthExpenseCount = 0;
  let prevMonthExpenses = 0;
  let totalExpenses = 0;
  for (const exp of expenses) {
    if (exp.status === 'pending' || exp.status === 'rejected') continue;
    const amount = Math.max(0, exp.amount || 0);
    totalExpenses += amount;
    if (exp.date.startsWith(monthPrefix)) {
      monthExpenses += amount;
      monthExpenseCount += 1;
      if (exp.paymentSource === 'petty_cash') {
        monthPettyCashExpenses += amount;
      }
    } else if (exp.date.startsWith(prevMonthPrefix)) {
      prevMonthExpenses += amount;
    }
  }
  const pettyCashSummary = computePettyCashSummary(
    pettyCash,
    expenses,
    pettyCashLowThreshold
  );

  const monthNetProfit = monthIncome - monthExpenses;
  const prevMonthNetProfit = prevMonthIncome - prevMonthExpenses;
  const hasPrevMonthData = prevMonthIncome > 0 || prevMonthExpenses > 0;
  const netProfitDelta = Math.round((monthNetProfit - prevMonthNetProfit) * 100) / 100;
  const expensesDelta = Math.round((monthExpenses - prevMonthExpenses) * 100) / 100;
  const totalNetProfit = totalIncome - totalExpenses;
  const avgDailyIncome = totalLoggedDays > 0 ? totalIncome / totalLoggedDays : 0;

  const visibleDrivers =
    selectedDriverId === 'all'
      ? drivers
      : drivers.filter((driver) => driver.id === selectedDriverId);

  const driverEntries = visibleDrivers.map((driver) => {
    const summary = computeDriverCashbond(driver, days);
    const monthMatchingDays = days.filter(
      (dayItem) =>
        !isWednesdayIso(dayItem.date) &&
        dayItem.driverId === driver.id &&
        dayItem.date.startsWith(monthPrefix)
    );
    const monthDaysDriven = monthMatchingDays.length;
    const monthBoundary =
      Math.round(
        monthMatchingDays.reduce((sum, dayItem) => sum + Math.max(0, dayItem.boundary || 0), 0) *
          100
      ) / 100;
    const monthCashbond =
      Math.round(
        monthMatchingDays.reduce((sum, dayItem) => sum + Math.max(0, dayItem.cashbond || 0), 0) *
          100
      ) / 100;
    return {
      driver,
      summary,
      monthDaysDriven,
      monthBoundary,
      monthCashbond,
    };
  });

  const totalBalance = driverEntries.reduce((sum, item) => sum + item.summary.balance, 0);
  const totalDaysDriven = driverEntries.reduce((sum, item) => sum + item.summary.daysDriven, 0);
  const totalUnsettledShort = driverEntries.reduce(
    (sum, item) => sum + item.summary.unsettledShort,
    0
  );

  const selectedDriverName =
    selectedDriverId === 'all'
      ? null
      : drivers.find((d) => d.id === selectedDriverId)?.name ?? null;

  const markCopied = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const handleCopyMonthlyPnl = () => {
    const lines = [
      `CK Taxi — ${monthYearLabel} P&L`,
      selectedDriverName ? `Driver Filter: ${selectedDriverName}` : 'Scope: All Drivers',
      `Boundary Income (${monthLoggedDays}d): ${formatPhp(monthIncome)}`,
      `Maintenance & Expenses (${monthExpenseCount}): -${formatPhp(monthExpenses)}`,
      `Net Profit: ${formatPhp(monthNetProfit)}`,
      `Cashbond Held: ${formatPhp(totalBalance)}`,
      `Petty Cash Balance: ${formatPhp(pettyCashSummary.balance)}`,
    ];
    if (totalUnsettledShort > 0) {
      lines.push(`Unsettled Shorts: ${formatPhp(totalUnsettledShort)}`);
    }
    markCopied('pnl', lines.join('\n'));
  };

  const handleCopyDriverStatement = (
    driver: TaxiDriver,
    summary: ReturnType<typeof computeDriverCashbond>,
    monthDaysDriven: number,
    monthBoundary: number,
    monthCashbond: number
  ) => {
    const lines = [
      `CK Taxi — Cashbond Statement`,
      `Driver: ${driver.name}`,
      `As of: ${format(new Date(), 'MMM d, yyyy')}`,
      `${monthYearLabel}: ${monthDaysDriven}d · Boundary ${formatPhp(monthBoundary)} · Cashbond +${formatPhp(monthCashbond)}`,
      `All-Time Days Driven: ${summary.daysDriven}d`,
      `Starting Bond: ${formatPhp(driver.initialCashbond)}`,
      `Cashbond Earned: +${formatPhp(summary.earned)}`,
    ];
    if (summary.deducted > 0) {
      lines.push(`Deductions: -${formatPhp(summary.deducted)}`);
    }
    if (summary.refunded > 0) {
      lines.push(`Refunds Released: -${formatPhp(summary.refunded)}`);
    }
    lines.push(
      `Current Balance: ${formatPhp(summary.balance)}${
        driver.cashbondCap ? ` / ${formatPhp(driver.cashbondCap)} cap` : ''
      }`
    );
    if (summary.unsettledShort > 0) {
      lines.push(`Unsettled Boundary Short: ${formatPhp(summary.unsettledShort)}`);
    }
    markCopied(`stmt:${driver.id}`, lines.join('\n'));
  };

  const handleCopyStaffCashbondStatement = (
    driver: TaxiDriver,
    summary: ReturnType<typeof computeDriverCashbond>,
    monthDaysDriven: number
  ) => {
    const lines = [
      `CK Taxi — Cashbond Statement`,
      `Driver: ${driver.name}`,
      `As of: ${format(new Date(), 'MMM d, yyyy')}`,
      `${monthYearLabel}: ${monthDaysDriven}d driven`,
      `All-Time Days Driven: ${summary.daysDriven}d`,
      `Starting Bond: ${formatPhp(driver.initialCashbond)}`,
      `Cashbond Earned: +${formatPhp(summary.earned)}`,
    ];
    if (summary.deducted > 0) {
      lines.push(`Deductions: -${formatPhp(summary.deducted)}`);
    }
    if (summary.refunded > 0) {
      lines.push(`Refunds Released: -${formatPhp(summary.refunded)}`);
    }
    lines.push(
      `Current Balance: ${formatPhp(summary.balance)}${
        driver.cashbondCap ? ` / ${formatPhp(driver.cashbondCap)} cap` : ''
      }`
    );
    markCopied(`stmt:${driver.id}`, lines.join('\n'));
  };

  const openDeductionForm = (
    driver: TaxiDriver,
    mode: TaxiDeductionType,
    balance: number
  ) => {
    setEditingBondDriverId(null);
    setDeductingDriverId(driver.id);
    setEntryType(mode);
    setDeductAmount(mode === 'refund' && balance > 0 ? String(balance) : '');
    setDeductDate(format(new Date(), 'yyyy-MM-dd'));
    setDeductReason(mode === 'refund' ? 'Cashbond release / refund' : '');
    setDeductError(null);
  };

  const openEditBondForm = (driver: TaxiDriver) => {
    setDeductingDriverId(null);
    setEditingBondDriverId(driver.id);
    setEditBondInput(String(driver.initialCashbond ?? 0));
    setEditCapInput(driver.cashbondCap ? String(driver.cashbondCap) : '');
    setEditBondError(null);
  };

  const handleSaveInitialCashbond = async (e: React.FormEvent, driverId: string) => {
    e.preventDefault();
    setEditBondError(null);

    const parsedBond = editBondInput.trim() === '' ? 0 : Number(editBondInput);
    if (!Number.isFinite(parsedBond) || parsedBond < 0) {
      setEditBondError('Starting cashbond must be 0 or greater.');
      return;
    }

    const parsedCap = editCapInput.trim() === '' ? null : Number(editCapInput);
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 0)) {
      setEditBondError('Bond cap must be 0 or greater.');
      return;
    }

    try {
      setIsSavingBond(true);
      await updateTaxiDriverCashbond(driverId, {
        initialCashbond: parsedBond,
        cashbondCap: parsedCap === 0 ? null : parsedCap,
      });
      await onStateChanged();
      setEditingBondDriverId(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setEditBondError(err instanceof Error ? err.message : 'Failed to update bond settings.');
    } finally {
      setIsSavingBond(false);
    }
  };

  const handleSaveDeduction = async (e: React.FormEvent, driverId: string) => {
    e.preventDefault();
    setDeductError(null);

    const parsedAmount = Number(deductAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setDeductError('Enter an amount greater than 0.');
      return;
    }
    if (!deductDate) {
      setDeductError('Select a date.');
      return;
    }
    if (!deductReason.trim()) {
      setDeductError('Enter a reason.');
      return;
    }

    try {
      setIsSavingDeduction(true);
      await addTaxiDeduction(driverId, {
        amount: parsedAmount,
        date: deductDate,
        reason: deductReason.trim(),
        type: entryType,
      });
      await onStateChanged();
      setDeductingDriverId(null);
      setOpenHistoryId(driverId);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setDeductError(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setIsSavingDeduction(false);
    }
  };

  const handleSettleShorts = async (driver: TaxiDriver, deductFromBond: boolean) => {
    const shortDays = days.filter(
      (d) => d.driverId === driver.id && getDayBoundaryShort(d) > 0
    );
    if (shortDays.length === 0) return;
    const totalShort =
      Math.round(shortDays.reduce((s, d) => s + getDayBoundaryShort(d), 0) * 100) /
      100;

    try {
      setSettlingDriverId(driver.id);
      if (deductFromBond) {
        await addTaxiDeduction(driver.id, {
          date: format(new Date(), 'yyyy-MM-dd'),
          amount: totalShort,
          reason: `Boundary short settled (${shortDays.length}d)`,
          type: 'deduction',
        });
      }
      await Promise.all(
        shortDays.map((day) =>
          saveTaxiDay(day.date, {
            driverId: day.driverId,
            boundary: day.boundary,
            expectedBoundary: day.expectedBoundary ?? 0,
            shortSettled: true,
            cashbond: day.cashbond,
            note: day.note,
          })
        )
      );
      await onStateChanged();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setDeductError(err instanceof Error ? err.message : 'Failed to settle short.');
    } finally {
      setSettlingDriverId(null);
    }
  };

  const handleDeleteDeduction = async (driverId: string, deductionId: string) => {
    const key = `${driverId}:${deductionId}`;
    try {
      setDeletingKey(key);
      await deleteTaxiDeduction(driverId, deductionId);
      await onStateChanged();
      setConfirmDeleteKey(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setDeductError(err instanceof Error ? err.message : 'Failed to remove entry.');
    } finally {
      setDeletingKey(null);
    }
  };

  if (isLoading && drivers.length === 0 && days.length === 0) {
    if (readOnly) {
      return (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 animate-pulse space-y-2.5"
            >
              <div className="h-4 w-32 bg-zinc-800 rounded" />
              <div className="h-3 w-24 bg-zinc-800/70 rounded" />
            </div>
          ))}
        </div>
      );
    }

    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 animate-pulse space-y-2.5"
          >
            <div className="h-3 w-24 bg-zinc-800 rounded" />
            <div className="h-7 w-20 bg-zinc-800 rounded" />
            <div className="h-3 w-20 bg-zinc-800/70 rounded" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* P&L, Cashbond & Petty Cash KPI Cards */}
      {!readOnly && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">
              {monthLabel} Net Profit
            </span>
            <button
              type="button"
              onClick={handleCopyMonthlyPnl}
              className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] text-zinc-300 inline-flex items-center gap-1"
              title="Copy monthly P&L summary"
            >
              {copiedKey === 'pnl' ? (
                <>
                  <Check className="w-2.5 h-2.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>P&amp;L</span>
                </>
              )}
            </button>
          </div>
          <div className="mt-2 space-y-0.5">
            <span
              className={`block text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
                monthNetProfit < 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {formatPhp(monthNetProfit)}
            </span>
            <span className="block text-[11px] text-zinc-500 tabular-nums truncate">
              In {formatPhp(monthIncome)} · Exp {formatPhp(monthExpenses)}
            </span>
            {hasPrevMonthData && (
              <span
                className={`block text-[10px] font-medium tabular-nums truncate ${
                  netProfitDelta >= 0 ? 'text-emerald-400/85' : 'text-rose-400/85'
                }`}
              >
                {netProfitDelta >= 0 ? `+${formatPhp(netProfitDelta)}` : formatPhp(netProfitDelta)} vs {prevMonthLabel}
              </span>
            )}
          </div>
        </div>

        <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
          <span className="text-xs font-medium text-zinc-400">
            {monthLabel} Expenses
          </span>
          <div className="mt-2 space-y-0.5">
            <span className="block text-xl sm:text-2xl font-semibold tracking-tight text-rose-400 tabular-nums">
              {formatPhp(monthExpenses)}
            </span>
            <span className="block text-[11px] text-zinc-500 tabular-nums truncate">
              {monthExpenseCount} {monthExpenseCount === 1 ? 'item' : 'items'} · All {formatPhp(totalExpenses)}
            </span>
            {monthPettyCashExpenses > 0 ? (
              <span className="block text-[10px] font-medium text-teal-400/90 tabular-nums truncate">
                {formatPhp(monthPettyCashExpenses)} via Petty Cash
              </span>
            ) : hasPrevMonthData ? (
              <span
                className={`block text-[10px] font-medium tabular-nums truncate ${
                  expensesDelta <= 0 ? 'text-emerald-400/85' : 'text-rose-400/85'
                }`}
              >
                {expensesDelta > 0 ? `+${formatPhp(expensesDelta)}` : formatPhp(expensesDelta)} vs {prevMonthLabel}
              </span>
            ) : null}
          </div>
        </div>

        <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-400">All-Time Net</span>
            {selectedDriverName && (
              <span className="text-[11px] text-emerald-400 truncate max-w-[90px]">
                {selectedDriverName}
              </span>
            )}
          </div>
          <div className="mt-2 space-y-0.5">
            <span
              className={`block text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
                totalNetProfit < 0 ? 'text-rose-400' : 'text-zinc-50'
              }`}
            >
              {formatPhp(totalNetProfit)}
            </span>
            <span className="block text-[11px] text-zinc-500 tabular-nums truncate">
              {totalLoggedDays > 0
                ? `avg ${formatPhp(avgDailyIncome)}/d · ${totalLoggedDays}d`
                : '—'}
            </span>
          </div>
        </div>

        <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 flex flex-col justify-between">
          <span className="text-xs font-medium text-zinc-400">Cashbond Held</span>
          <div className="mt-2 space-y-0.5">
            <span
              className={`block text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
                totalBalance < 0 ? 'text-rose-400' : 'text-amber-300'
              }`}
            >
              {formatPhp(totalBalance)}
            </span>
            <span className="block text-[11px] text-zinc-500 tabular-nums truncate">
              {totalDaysDriven} {totalDaysDriven === 1 ? 'day' : 'days'}
              {totalUnsettledShort > 0 && (
                <span className="text-amber-300"> · {formatPhp(totalUnsettledShort)} short</span>
              )}
            </span>
          </div>
        </div>

        <div
          className={`col-span-2 md:col-span-1 bg-[#111113] rounded-xl p-3.5 sm:p-4 flex flex-col justify-between border transition-colors ${
            pettyCashSummary.negative
              ? 'border-rose-500/45'
              : pettyCashSummary.lowBalance
              ? 'border-amber-500/45'
              : 'border-teal-500/35'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-teal-400" aria-hidden="true" />
              <span>Petty Cash</span>
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                pettyCashSummary.negative
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                  : pettyCashSummary.lowBalance
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                  : 'bg-teal-500/15 text-teal-300 border-teal-500/30'
              }`}
            >
              {pettyCashSummary.negative
                ? 'Negative'
                : pettyCashSummary.lowBalance
                ? 'Low Fund'
                : 'Healthy'}
            </span>
          </div>
          <div className="mt-2 space-y-0.5">
            <span
              className={`block text-xl sm:text-2xl font-semibold tracking-tight tabular-nums ${
                pettyCashSummary.negative
                  ? 'text-rose-400'
                  : pettyCashSummary.lowBalance
                  ? 'text-amber-300'
                  : 'text-teal-300'
              }`}
            >
              {formatPhp(pettyCashSummary.balance)}
            </span>
            <span className="block text-[11px] text-zinc-500 tabular-nums truncate">
              In {formatPhp(pettyCashSummary.totalTopups)} · Out{' '}
              {formatPhp(pettyCashSummary.totalSpent + pettyCashSummary.totalWithdrawals)}
            </span>
            <span className="block text-[10px] font-medium text-zinc-500 tabular-nums truncate">
              Low alert ≤ {formatPhp(pettyCashLowThreshold)}
            </span>
          </div>
        </div>
      </div>
      )}

      {/* Per-Driver Cashbond Cards */}
      {drivers.length === 0 ? (
        <div className="bg-[#111113] border border-zinc-800/80 rounded-xl px-4 py-3 text-xs text-zinc-400">
          {readOnly ? (
            'No taxi drivers listed yet.'
          ) : (
            <>
              No taxi drivers yet. Add a driver from the{' '}
              <span className="text-zinc-200 font-medium">Driver</span> dropdown below to
              assign days and track cashbond.
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {driverEntries.map(({ driver, summary, monthDaysDriven, monthBoundary, monthCashbond }) => {
            const isDeducting = deductingDriverId === driver.id;
            const isEditingBond = editingBondDriverId === driver.id;
            const isSettling = settlingDriverId === driver.id;
            const hasPublicHistory =
              driver.deductions.length > 0 && selectedDriverId === 'all';
            const canPickColor = readOnly && !driver.color;
            const showLockedColorChip = readOnly && Boolean(driver.color);
            const showHistory =
              driver.deductions.length > 0 &&
              (selectedDriverId !== 'all' || openHistoryId === driver.id);
            const hasCap = Boolean(driver.cashbondCap && driver.cashbondCap > 0);
            const capPct = hasCap
              ? Math.min(
                  100,
                  Math.max(0, Math.round((summary.balance / (driver.cashbondCap || 1)) * 100))
                )
              : 0;

            return (
              <div
                key={driver.id}
                className="bg-[#111113] border border-zinc-800/80 rounded-xl p-3.5 sm:p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${getDriverColor(driver.id, drivers).dot}`}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-zinc-100 truncate">
                        {driver.name}
                      </h3>
                      {summary.capReached && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300 shrink-0">
                          Capped
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
                      {summary.daysDriven}d ({formatPhp(summary.earned)})
                      {driver.initialCashbond > 0 && ` + ${formatPhp(driver.initialCashbond)} start`}
                      {summary.deducted > 0 && ` − ${formatPhp(summary.deducted)}`}
                      {summary.refunded > 0 && ` − ${formatPhp(summary.refunded)} ref`}
                    </p>
                    <p className="text-[11px] text-zinc-400 tabular-nums mt-0.5">
                      <span className="text-zinc-500">{monthLabel}:</span>{' '}
                      {monthDaysDriven > 0 ? (
                        readOnly ? (
                          <span>{monthDaysDriven}d driven</span>
                        ) : (
                          <>
                            <span>{monthDaysDriven}d</span>
                            {' · '}
                            <span className="text-emerald-400 font-medium">
                              {formatPhp(monthBoundary)}
                            </span>
                          </>
                        )
                      ) : (
                        <span className="text-zinc-500">No days</span>
                      )}
                    </p>
                  </div>

                  <span
                    className={`text-base sm:text-lg font-semibold tabular-nums shrink-0 ${
                      summary.balance < 0 ? 'text-rose-400' : 'text-amber-300'
                    }`}
                  >
                    {formatPhp(summary.balance)}
                  </span>
                </div>

                {hasCap && driver.cashbondCap && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-zinc-400 tabular-nums">
                      <span>Bond cap {formatPhp(driver.cashbondCap)}</span>
                      <span>
                        {summary.capReached
                          ? '100%'
                          : `${formatPhp(Math.max(0, driver.cashbondCap - summary.balance))} left`}
                      </span>
                    </div>
                    <div className="h-[3px] w-full rounded-full bg-zinc-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] ${
                          summary.capReached ? 'bg-emerald-500' : 'bg-amber-400'
                        }`}
                        style={{ width: `${capPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {!readOnly && summary.unsettledShort > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-amber-500/[0.08] border border-amber-500/30 text-[11px]">
                    <span className="text-amber-200 font-medium tabular-nums">
                      Short: {formatPhp(summary.unsettledShort)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isSettling}
                        onClick={() => handleSettleShorts(driver, true)}
                        className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 text-[10px] font-medium disabled:opacity-50"
                      >
                        {isSettling ? '...' : 'Deduct Short'}
                      </button>
                      <button
                        type="button"
                        disabled={isSettling}
                        onClick={() => handleSettleShorts(driver, false)}
                        className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/30 text-[10px] font-medium disabled:opacity-50"
                      >
                        Mark Paid
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-zinc-800/60">
                    {!readOnly ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            isDeducting && entryType === 'deduction'
                              ? setDeductingDriverId(null)
                              : openDeductionForm(driver, 'deduction', summary.balance)
                          }
                          className="px-2 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors inline-flex items-center gap-1"
                        >
                          <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isDeducting && entryType === 'deduction' ? 'Close' : 'Deduct'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            isDeducting && entryType === 'refund'
                              ? setDeductingDriverId(null)
                              : openDeductionForm(driver, 'refund', summary.balance)
                          }
                          className="px-2 py-1.5 rounded-lg text-xs font-medium bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 transition-colors inline-flex items-center gap-1"
                        >
                          <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isDeducting && entryType === 'refund' ? 'Close' : 'Refund'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            isEditingBond ? setEditingBondDriverId(null) : openEditBondForm(driver)
                          }
                          className="px-2 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>{isEditingBond ? 'Close' : 'Edit Bond'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setColorPickerDriverId(driver.id)}
                          className="px-2 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors inline-flex items-center gap-1"
                        >
                          <Palette className="w-3 h-3" aria-hidden="true" />
                          <span>Color</span>
                        </button>
                      </div>
                    ) : canPickColor ? (
                      <button
                        type="button"
                        onClick={() => setColorPickerDriverId(driver.id)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/35 transition-colors inline-flex items-center gap-1"
                      >
                        <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Choose Color</span>
                      </button>
                    ) : showLockedColorChip ? (
                      <span
                        title="Only the admin can change a driver's color once chosen"
                        className="px-2 py-1 rounded-md bg-zinc-900/70 border border-zinc-800 text-[11px] text-zinc-400 inline-flex items-center gap-1"
                      >
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Color locked</span>
                      </span>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-1">
                      {readOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyStaffCashbondStatement(
                              driver,
                              summary,
                              monthDaysDriven
                            )
                          }
                          className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors inline-flex items-center gap-1"
                          title="Copy cashbond statement"
                        >
                          {copiedKey === `stmt:${driver.id}` ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                              <span className="text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>Copy Statement</span>
                            </>
                          )}
                        </button>
                      )}
                      {!readOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyDriverStatement(
                                driver,
                                summary,
                                monthDaysDriven,
                                monthBoundary,
                                monthCashbond
                              )
                            }
                            className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors inline-flex items-center gap-1"
                            title="Copy driver statement"
                          >
                            {copiedKey === `stmt:${driver.id}` ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadDriverMonthlyCsv({ driver, days, displayMonth })
                            }
                            className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 transition-colors inline-flex items-center gap-1"
                            title={`Export ${monthYearLabel} CSV statement for ${driver.name}`}
                          >
                            <Download className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                            <span>CSV</span>
                          </button>
                        </>
                      )}

                      {hasPublicHistory && (
                        <button
                          type="button"
                          onClick={() =>
                            setOpenHistoryId(openHistoryId === driver.id ? null : driver.id)
                          }
                          className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors inline-flex items-center gap-1"
                        >
                          <span>History ({driver.deductions.length})</span>
                          {openHistoryId === driver.id ? (
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                {!readOnly && isEditingBond && (
                  <form
                    onSubmit={(e) => handleSaveInitialCashbond(e, driver.id)}
                    className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2"
                  >
                    {editBondError && (
                      <p className="text-[11px] text-rose-400">{editBondError}</p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label
                          htmlFor={`edit-bond-${driver.id}`}
                          className="block text-[11px] font-medium text-zinc-400 mb-1"
                        >
                          Starting Bond (₱)
                        </label>
                        <input
                          id={`edit-bond-${driver.id}`}
                          type="number"
                          min="0"
                          step="any"
                          placeholder="0"
                          value={editBondInput}
                          onChange={(e) => setEditBondInput(e.target.value)}
                          className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tabular-nums"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-cap-${driver.id}`}
                          className="block text-[11px] font-medium text-zinc-400 mb-1"
                        >
                          Bond Cap (₱)
                        </label>
                        <input
                          id={`edit-cap-${driver.id}`}
                          type="number"
                          min="0"
                          step="any"
                          placeholder="No cap"
                          value={editCapInput}
                          onChange={(e) => setEditCapInput(e.target.value)}
                          className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingBondDriverId(null)}
                        className="px-2 py-1 rounded text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingBond}
                        className="px-2.5 py-1 rounded text-xs font-medium bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-50"
                      >
                        {isSavingBond ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </form>
                )}

                {!readOnly && isDeducting && (
                  <form
                    onSubmit={(e) => handleSaveDeduction(e, driver.id)}
                    className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2"
                  >
                    {deductError && (
                      <p className="text-[11px] text-rose-400">{deductError}</p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        aria-label="Amount in pesos"
                        placeholder="Amount (₱)"
                        value={deductAmount}
                        onChange={(e) => setDeductAmount(e.target.value)}
                        className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500 tabular-nums"
                      />
                      <input
                        type="date"
                        required
                        aria-label="Entry date"
                        value={deductDate}
                        onChange={(e) => setDeductDate(e.target.value)}
                        className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                      />
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      aria-label="Entry reason"
                      placeholder={
                        entryType === 'refund'
                          ? 'Reason (e.g., Driver exit bond payout)'
                          : 'Reason (e.g., Bumper scratch repair)'
                      }
                      value={deductReason}
                      onChange={(e) => setDeductReason(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDeductingDriverId(null)}
                        className="px-2.5 py-1 rounded text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingDeduction}
                        className={`px-2.5 py-1 rounded text-xs font-medium text-white disabled:opacity-50 ${
                          entryType === 'refund'
                            ? 'bg-sky-600 hover:bg-sky-500'
                            : 'bg-rose-600 hover:bg-rose-500'
                        }`}
                      >
                        {isSavingDeduction
                          ? 'Saving...'
                          : entryType === 'refund'
                          ? 'Release Refund'
                          : 'Save Deduction'}
                      </button>
                    </div>
                  </form>
                )}

                {showHistory && (
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800/60 max-h-40 overflow-y-auto">
                    {driver.deductions
                      .slice()
                      .reverse()
                      .map((item) => {
                        const key = `${driver.id}:${item.id}`;
                        const isConfirming = confirmDeleteKey === key;
                        const isRefund = item.type === 'refund';

                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-zinc-950/70 border border-zinc-800/60"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1 py-0.2 rounded text-[9px] font-medium uppercase ${
                                    isRefund
                                      ? 'bg-sky-500/15 text-sky-300'
                                      : 'bg-rose-500/15 text-rose-300'
                                  }`}
                                >
                                  {isRefund ? 'Refund' : 'Deduct'}
                                </span>
                                <span className="text-zinc-300 truncate">{item.reason}</span>
                              </div>
                              <div className="text-[10px] text-zinc-500 font-mono">
                                {item.date}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`font-medium tabular-nums ${
                                  isRefund ? 'text-sky-300' : 'text-rose-400'
                                }`}
                              >
                                -{formatPhp(item.amount)}
                              </span>
                              {!readOnly && (isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={deletingKey === key}
                                    onClick={() => handleDeleteDeduction(driver.id, item.id)}
                                    className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px]"
                                  >
                                    Del
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-200"
                                    aria-label="Cancel delete entry"
                                  >
                                    <X className="w-3 h-3" aria-hidden="true" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteKey(key)}
                                  className="p-2 sm:p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                                  aria-label={`Remove entry ${item.reason}`}
                                >
                                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <TaxiDriverColorModal
        driver={colorPickerDriver}
        isAdmin={!readOnly}
        onClose={() => setColorPickerDriverId(null)}
        onSaved={onStateChanged}
        onUnauthorized={onUnauthorized}
      />
    </div>
  );
};
