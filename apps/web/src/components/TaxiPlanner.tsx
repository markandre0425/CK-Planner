import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  parseISO,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import { AlertCircle, CalendarPlus, CalendarRange, ChevronLeft, ChevronRight, ClipboardCheck, Download, Gauge, Pencil, Plus, Users, X } from 'lucide-react';
import { TaxiDayEntry, TaxiDriver, TaxiExpense, TaxiPettyCashEntry, TaxiSettings } from '../types.js';
import {
  fetchPublicTaxiState,
  fetchTaxiState,
  UnauthorizedError,
  updateTaxiSettings,
} from '../api.js';
import {
  computeDriverCashbond,
  formatPhp,
  getDayBoundaryShort,
  isWednesdayIso,
  TaxiCashbondPanel,
} from './TaxiCashbondPanel.js';
import { TaxiDriverDropdown } from './TaxiDriverDropdown.js';
import { TaxiDayModal } from './TaxiDayModal.js';
import { TaxiExpensesPanel } from './TaxiExpensesPanel.js';
import { TaxiPettyCashPanel } from './TaxiPettyCashPanel.js';
import { TaxiStaffMaintenancePanel } from './TaxiStaffMaintenancePanel.js';
import { TaxiStaffAccountsModal } from './TaxiStaffAccountsModal.js';
import { TaxiQuickFillModal } from './TaxiQuickFillModal.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';
import { downloadTaxiMonthlyCsv } from '../utils/exportTaxiCsv.js';

interface TaxiPlannerProps {
  readOnly?: boolean;
  refreshKey: number;
  onLoadingChange?: (loading: boolean) => void;
  onUnauthorized?: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const TaxiPlanner: React.FC<TaxiPlannerProps> = ({
  readOnly = false,
  refreshKey,
  onLoadingChange,
  onUnauthorized,
}) => {
  const [drivers, setDrivers] = useState<TaxiDriver[]>([]);
  const [days, setDays] = useState<TaxiDayEntry[]>([]);
  const [expenses, setExpenses] = useState<TaxiExpense[]>([]);
  const [pettyCash, setPettyCash] = useState<TaxiPettyCashEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDriverId, setSelectedDriverId] = useState<string | 'all'>('all');
  const [editingDateIso, setEditingDateIso] = useState<string | null>(null);
  const [isQuickFillOpen, setIsQuickFillOpen] = useState(false);
  const [isStaffAccountsOpen, setIsStaffAccountsOpen] = useState(false);
  const [taxiSettings, setTaxiSettings] = useState<TaxiSettings>({
    defaultBoundary: 1700,
    defaultCashbond: 100,
    pettyCashLowThreshold: 500,
    pmsIntervalKm: 5000,
    lastPmsOdometer: null,
    ltoExpiry: null,
    franchiseExpiry: null,
    insuranceExpiry: null,
  });
  const defaultBoundary = taxiSettings.defaultBoundary;
  const defaultCashbond = taxiSettings.defaultCashbond;
  const [editingDefaultField, setEditingDefaultField] = useState<'boundary' | 'cashbond' | null>(null);
  const [defaultSettingInput, setDefaultSettingInput] = useState('1700');
  const [isSavingDefaultSetting, setIsSavingDefaultSetting] = useState(false);
  const [defaultSettingError, setDefaultSettingError] = useState<string | null>(null);

  const activeEditingDefaultField = readOnly ? null : editingDefaultField;

  const loadTaxiState = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setIsLoading(true);
        onLoadingChange?.(true);
        setErrorMessage(null);
        const state = readOnly
          ? await fetchPublicTaxiState(signal)
          : await fetchTaxiState(signal);
        if (signal?.aborted) return;
        setDrivers(state.drivers);
        setDays(state.days);
        setExpenses(state.expenses);
        setPettyCash(state.pettyCash || []);
        setTaxiSettings(state.settings);
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        if (err instanceof UnauthorizedError) {
          onUnauthorized?.();
          return;
        }
        console.error('Failed to load taxi planner:', err);
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to load taxi planner.'
        );
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          onLoadingChange?.(false);
        }
      }
    },
    [readOnly, onLoadingChange, onUnauthorized]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTaxiState(controller.signal);
    return () => controller.abort();
  }, [loadTaxiState, refreshKey]);

  const daysByDate = useMemo(() => {
    const map = new Map<string, TaxiDayEntry>();
    for (const day of days) {
      map.set(day.date, day);
    }
    return map;
  }, [days]);

  const expensesByDate = useMemo(() => {
    const map = new Map<string, TaxiExpense[]>();
    for (const exp of expenses) {
      if (exp.status === 'pending' || exp.status === 'rejected') continue;
      const list = map.get(exp.date);
      if (list) {
        list.push(exp);
      } else {
        map.set(exp.date, [exp]);
      }
    }
    return map;
  }, [expenses]);

  const driverBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const driver of drivers) {
      map.set(driver.id, computeDriverCashbond(driver, days).balance);
    }
    return map;
  }, [drivers, days]);

  const { latestOdometer, odometerDeltaByDate } = useMemo(() => {
    const readings = days
      .filter(
        (dayEntry): dayEntry is TaxiDayEntry & { odometerReading: number } =>
          isWednesdayIso(dayEntry.date) &&
          typeof dayEntry.odometerReading === 'number' &&
          Number.isFinite(dayEntry.odometerReading)
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    const deltaMap = new Map<string, number>();
    for (let idx = 1; idx < readings.length; idx += 1) {
      const diff = readings[idx].odometerReading - readings[idx - 1].odometerReading;
      if (diff >= 0) {
        deltaMap.set(readings[idx].date, diff);
      }
    }

    const lastEntry = readings.length > 0 ? readings[readings.length - 1] : null;
    return {
      odometerDeltaByDate: deltaMap,
      latestOdometer: lastEntry
        ? {
            date: lastEntry.date,
            reading: lastEntry.odometerReading,
            deltaKm: deltaMap.get(lastEntry.date) ?? null,
          }
        : null,
    };
  }, [days]);

  const previousDriverIdForEditingDate = useMemo(() => {
    if (!editingDateIso || isWednesdayIso(editingDateIso)) return null;
    let cursorDate = parseISO(editingDateIso);
    for (let lookback = 0; lookback < 3; lookback += 1) {
      cursorDate = subDays(cursorDate, 1);
      const candidateIso = format(cursorDate, 'yyyy-MM-dd');
      if (isWednesdayIso(candidateIso)) continue;
      const candidateEntry = daysByDate.get(candidateIso);
      if (candidateEntry?.driverId) {
        return candidateEntry.driverId;
      }
      break;
    }
    return null;
  }, [editingDateIso, daysByDate]);

  const handleSaveDefaultSetting = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingDefaultField) return;
    setDefaultSettingError(null);

    const parsedAmount =
      defaultSettingInput.trim() === '' ? NaN : Number(defaultSettingInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setDefaultSettingError('Enter 0 or greater.');
      return;
    }

    try {
      setIsSavingDefaultSetting(true);
      const patch =
        editingDefaultField === 'boundary'
          ? { defaultBoundary: parsedAmount }
          : { defaultCashbond: parsedAmount };
      const savedSettings = await updateTaxiSettings(patch);
      setTaxiSettings(savedSettings);
      setEditingDefaultField(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setDefaultSettingError(
        err instanceof Error ? err.message : 'Failed to save default taxi setting.'
      );
    } finally {
      setIsSavingDefaultSetting(false);
    }
  };

  const monthStart = startOfMonth(displayMonth);
  const monthEnd = endOfMonth(displayMonth);
  const calendarDays = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const leadingBlanks = getDay(monthStart);
  const trailingBlanks = (7 - ((leadingBlanks + calendarDays.length) % 7)) % 7;
  const todayIso = format(new Date(), 'yyyy-MM-dd');

  const unloggedPastDates = useMemo(() => {
    if (readOnly) return [] as string[];
    const missing: string[] = [];
    for (const dayDate of calendarDays) {
      const iso = format(dayDate, 'yyyy-MM-dd');
      if (iso >= todayIso || isWednesdayIso(iso)) continue;
      const entry = daysByDate.get(iso);
      const hasLog =
        Boolean(entry?.driverId) ||
        (entry?.boundary ?? 0) > 0 ||
        (entry?.cashbond ?? 0) > 0 ||
        Boolean(entry?.note?.trim());
      if (!hasLog) {
        missing.push(iso);
      }
    }
    return missing;
  }, [readOnly, calendarDays, todayIso, daysByDate]);

  return (
    <div className="space-y-4 sm:space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => void loadTaxiState()}
            className="text-xs font-medium underline hover:text-rose-100 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      <TaxiCashbondPanel
        readOnly={readOnly}
        drivers={drivers}
        days={days}
        expenses={expenses}
        pettyCash={pettyCash}
        pettyCashLowThreshold={taxiSettings.pettyCashLowThreshold}
        displayMonth={displayMonth}
        selectedDriverId={selectedDriverId}
        isLoading={isLoading}
        onStateChanged={() => loadTaxiState()}
        onUnauthorized={onUnauthorized}
      />

      {!readOnly && (
        <TaxiPettyCashPanel
          entries={pettyCash}
          expenses={expenses}
          lowThreshold={taxiSettings.pettyCashLowThreshold}
          onStateChanged={() => loadTaxiState()}
          onUnauthorized={onUnauthorized}
        />
      )}

      {readOnly ? (
        <TaxiStaffMaintenancePanel
          expenses={expenses}
          latestOdometer={latestOdometer}
          settings={taxiSettings}
          onStateChanged={() => loadTaxiState()}
          onUnauthorized={onUnauthorized}
        />
      ) : (
        <TaxiExpensesPanel
          expenses={expenses}
          displayMonth={displayMonth}
          latestOdometer={latestOdometer}
          settings={taxiSettings}
          onStateChanged={() => loadTaxiState()}
          onUnauthorized={onUnauthorized}
        />
      )}

      <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-4">
        {/* Month Nav, Legend & Driver Dropdown */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-50">
              {format(displayMonth, 'MMMM yyyy')}
            </h2>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDisplayMonth(startOfMonth(new Date()))}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-zinc-50 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors"
              >
                Today
              </button>
              {(!readOnly || isWednesdayIso(todayIso)) && (
                <button
                  type="button"
                  onClick={() => {
                    setDisplayMonth(startOfMonth(new Date()));
                    setEditingDateIso(todayIso);
                  }}
                  title={isWednesdayIso(todayIso) ? 'Log today coding day odometer or note' : 'Log today taxi boundary'}
                  className="px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg transition-colors inline-flex items-center gap-1"
                >
                  <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Log Today</span>
                </button>
              )}
              {!readOnly && drivers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsQuickFillOpen(true)}
                  title="Batch-fill multiple driving days at once (skips Wednesdays)"
                  className="px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:text-sky-200 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg transition-colors inline-flex items-center gap-1"
                >
                  <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quick Fill</span>
                </button>
              )}
              {!readOnly && unloggedPastDates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEditingDateIso(unloggedPastDates[0])}
                  title={`Click to log earliest missed day (${unloggedPastDates[0]})`}
                  className="px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:text-amber-200 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg transition-colors inline-flex items-center gap-1 tabular-nums"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{unloggedPastDates.length} unlogged</span>
                </button>
              )}
              <div className="flex items-center bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => setDisplayMonth(subMonths(displayMonth, 1))}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-50 hover:bg-zinc-800 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => setDisplayMonth(addMonths(displayMonth, 1))}
                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-50 hover:bg-zinc-800 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400" aria-hidden="true" />
                {readOnly ? 'Blocked (Wed)' : 'Blocked (Wed) / Exp'}
              </span>
              {!readOnly && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  Boundary
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" aria-hidden="true" />
                {readOnly ? 'Cashbond' : 'Cashbond / Short'}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {!readOnly && (activeEditingDefaultField ? (
                <div className="space-y-1">
                  <form
                    onSubmit={handleSaveDefaultSetting}
                    className="flex items-center gap-1.5 w-full sm:w-auto"
                  >
                    <span className="text-[11px] font-medium text-zinc-400 capitalize shrink-0">
                      {editingDefaultField}:
                    </span>
                    <div className="relative flex-1 sm:flex-none">
                      <span
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 pointer-events-none"
                        aria-hidden="true"
                      >
                        ₱
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        autoFocus
                        aria-label={`Default ${editingDefaultField} rate`}
                        value={defaultSettingInput}
                        onChange={(e) => setDefaultSettingInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && !isSavingDefaultSetting) {
                            setEditingDefaultField(null);
                            setDefaultSettingError(null);
                          }
                        }}
                        className="w-full sm:w-28 pl-6 pr-2.5 py-1.5 rounded-lg bg-zinc-950 border border-emerald-500/60 text-xs text-zinc-100 focus:outline-none focus:border-emerald-400 tabular-nums"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSavingDefaultSetting}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors disabled:opacity-50 shrink-0"
                    >
                      {isSavingDefaultSetting ? '...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      disabled={isSavingDefaultSetting}
                      aria-label={`Cancel editing default ${editingDefaultField}`}
                      onClick={() => {
                        setEditingDefaultField(null);
                        setDefaultSettingError(null);
                      }}
                      className="p-2 sm:p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </form>
                  {defaultSettingError && (
                    <p className="text-[11px] text-rose-400">{defaultSettingError}</p>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultSettingInput(String(defaultBoundary));
                      setDefaultSettingError(null);
                      setEditingDefaultField('boundary');
                    }}
                    title="Change default daily boundary for new days"
                    className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 transition-colors flex items-center justify-between sm:justify-start gap-2"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-zinc-400">Boundary:</span>
                      <span className="text-emerald-400 font-semibold tabular-nums">
                        {formatPhp(defaultBoundary)}
                      </span>
                    </span>
                    <Pencil className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultSettingInput(String(defaultCashbond));
                      setDefaultSettingError(null);
                      setEditingDefaultField('cashbond');
                    }}
                    title="Change default daily cashbond for new days"
                    className="flex-1 sm:flex-none px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 transition-colors flex items-center justify-between sm:justify-start gap-2"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-zinc-400">Cashbond:</span>
                      <span className="text-amber-300 font-semibold tabular-nums">
                        {formatPhp(defaultCashbond)}
                      </span>
                    </span>
                    <Pencil className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              ))}

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setIsStaffAccountsOpen(true)}
                  title="Manage driver staff logins without Vercel redeploys"
                  className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 hover:text-zinc-50 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Users className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>Staff</span>
                </button>
              )}

              {!readOnly && (
                <button
                  type="button"
                  onClick={() =>
                    downloadTaxiMonthlyCsv({ displayMonth, days, expenses, pettyCash })
                  }
                  title={`Export ${format(displayMonth, 'MMMM yyyy')} taxi report as CSV`}
                  className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 hover:text-zinc-50 transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Export CSV</span>
                </button>
              )}

              {(!readOnly || drivers.length > 1) && (
                <TaxiDriverDropdown
                  readOnly={readOnly}
                  drivers={drivers}
                  driverBalances={driverBalances}
                  selectedDriverId={selectedDriverId}
                  onSelectDriver={setSelectedDriverId}
                  onDriversChanged={() => loadTaxiState()}
                  onUnauthorized={onUnauthorized}
                />
              )}
            </div>
          </div>
        </div>

        {/* 7-Column Calendar Grid */}
        <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <div className="min-w-[640px] space-y-1.5">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium uppercase tracking-wider pb-1">
              {WEEKDAYS.map((day) => (
                <span
                  key={day}
                  className={day === 'Wed' ? 'text-rose-400/80' : 'text-zinc-500'}
                >
                  {day}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: leadingBlanks }).map((_, idx) => (
                <div
                  key={`lead-${idx}`}
                  className="min-h-[94px] md:min-h-[108px] rounded-lg bg-zinc-950/30 border border-zinc-900/60"
                  aria-hidden="true"
                />
              ))}

              {calendarDays.map((dayItem) => {
                const dayIso = format(dayItem, 'yyyy-MM-dd');
                const entry = daysByDate.get(dayIso) ?? null;
                const dayExpenses = expensesByDate.get(dayIso) ?? [];
                const dayExpensesTotal = dayExpenses.reduce(
                  (sum, e) => sum + Math.max(0, e.amount || 0),
                  0
                );
                const dayShort = entry ? getDayBoundaryShort(entry) : 0;
                const isWednesday = isWednesdayIso(dayIso);
                const isTodayDate = dayIso === todayIso;
                const isCellInteractive = !readOnly || isWednesday;
                const wednesdayNotes = entry?.wednesdayNotes ?? [];
                const isDimmedByFilter =
                  !isWednesday &&
                  selectedDriverId !== 'all' &&
                  entry !== null &&
                  entry.driverId !== selectedDriverId;

                const hasContent =
                  !isWednesday &&
                  entry !== null &&
                  (Boolean(entry.driverName) ||
                    (!readOnly && (entry.boundary > 0 || Boolean(entry.note))));

                return (
                  <button
                    key={dayIso}
                    type="button"
                    disabled={!isCellInteractive}
                    onClick={() => {
                      if (isCellInteractive) {
                        setEditingDateIso(dayIso);
                      }
                    }}
                    aria-label={
                      isWednesday
                        ? `${format(dayItem, 'MMMM d, yyyy')} (Wednesday blocked, view or add notes)`
                        : readOnly
                        ? format(dayItem, 'MMMM d, yyyy')
                        : `Edit taxi log for ${format(dayItem, 'MMMM d, yyyy')}`
                    }
                    className={`group text-left min-h-[94px] md:min-h-[108px] p-2 rounded-lg border transition-colors flex flex-col justify-between ${
                      !isCellInteractive ? 'cursor-default' : ''
                    } ${
                      isWednesday
                        ? 'bg-rose-950/20 border-rose-500/25 hover:border-rose-500/50'
                        : hasContent
                        ? `bg-zinc-900/90 border-zinc-700/80 ${readOnly ? '' : 'hover:border-zinc-600'}`
                        : `bg-zinc-950/60 border-zinc-800/60 ${readOnly ? '' : 'hover:border-zinc-700 hover:bg-zinc-900/40'}`
                    } ${isTodayDate ? 'ring-1 ring-emerald-500/70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          isTodayDate
                            ? 'text-emerald-400 font-semibold'
                            : isWednesday
                            ? 'text-rose-300'
                            : 'text-zinc-300'
                        }`}
                      >
                        {format(dayItem, 'd')}
                      </span>

                      {isWednesday ? (
                        <span className="text-[9px] font-semibold uppercase tracking-wider bg-rose-500/15 text-rose-300 px-1.5 py-0.5 rounded">
                          Blocked
                        </span>
                      ) : isTodayDate ? (
                        <span className="text-[10px] font-medium text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded">
                          Today
                        </span>
                      ) : !readOnly ? (
                        <Plus
                          className="w-3 h-3 text-zinc-600 opacity-40 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>

                    {isWednesday ? (
                      <div className="mt-1.5 w-full space-y-1">
                        {typeof entry?.odometerReading === 'number' && (
                          <div className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-medium tabular-nums truncate flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1 min-w-0">
                              <Gauge className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {entry.odometerReading.toLocaleString('en-PH')} km
                              </span>
                            </span>
                            {odometerDeltaByDate.has(dayIso) && (
                              <span className="text-[9px] text-sky-200/80 shrink-0">
                                +{odometerDeltaByDate.get(dayIso)?.toLocaleString('en-PH')}
                              </span>
                            )}
                          </div>
                        )}
                        {(() => {
                          const checklist = entry?.wednesdayChecklist;
                          if (!checklist) return null;
                          const statuses = [
                            checklist.oil,
                            checklist.coolant,
                            checklist.tires,
                            checklist.brakes,
                            checklist.lightsAc,
                          ];
                          const okCount = statuses.filter((status) => status === 'ok').length;
                          const issueCount = statuses.filter((status) => status === 'issue').length;
                          if (okCount === 0 && issueCount === 0) return null;
                          return (
                            <div
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-medium tabular-nums truncate flex items-center gap-1 ${
                                issueCount > 0
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                              }`}
                            >
                              <ClipboardCheck className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                              <span className="truncate">
                                {issueCount > 0
                                  ? `${okCount}/5 · ${issueCount} issue`
                                  : `${okCount}/5 check`}
                              </span>
                            </div>
                          );
                        })()}
                        {!readOnly && dayExpensesTotal > 0 && (
                          <div className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-medium tabular-nums truncate">
                            -{formatPhp(dayExpensesTotal)} exp
                          </div>
                        )}
                        {wednesdayNotes.slice(0, 2).map((noteItem) => {
                          const noteTheme = getDriverColor(noteItem.driverId, drivers);
                          return (
                            <div
                              key={noteItem.id}
                              className={`px-1.5 py-0.5 rounded border text-[10px] leading-snug truncate flex items-center gap-1 ${noteTheme.noteCard}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${noteTheme.dot}`}
                                aria-hidden="true"
                              />
                              <span className="font-semibold shrink-0">{noteItem.driverName}:</span>
                              <span className="truncate">{noteItem.text}</span>
                            </div>
                          );
                        })}
                        {wednesdayNotes.length > 2 && (
                          <div className="text-[10px] text-zinc-400 font-medium px-1">
                            +{wednesdayNotes.length - 2} more
                          </div>
                        )}
                        {entry?.note && (
                          <div className="px-1.5 py-1 rounded bg-zinc-950/70 border border-rose-500/20 text-[11px] text-zinc-300 line-clamp-2 leading-snug">
                            {entry.note}
                          </div>
                        )}
                        {wednesdayNotes.length === 0 &&
                          !entry?.note &&
                          !entry?.wednesdayChecklist &&
                          typeof entry?.odometerReading !== 'number' &&
                          (readOnly || dayExpensesTotal === 0) && (
                            <span className="text-[10px] text-rose-400/50 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                              + odo / check
                            </span>
                          )}
                      </div>
                    ) : (
                      <div
                        className={`space-y-1 mt-1.5 w-full ${
                          isDimmedByFilter ? 'opacity-35' : ''
                        }`}
                      >
                        {isLoading && days.length === 0 ? (
                          <div className="h-4 w-full bg-zinc-800/60 rounded animate-pulse" />
                        ) : (
                          <>
                            {entry?.driverName && (
                              <div
                                className={`px-1.5 py-0.5 rounded border text-[11px] font-medium truncate flex items-center gap-1 ${
                                  getDriverColor(entry.driverId, drivers).badge
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    getDriverColor(entry.driverId, drivers).dot
                                  }`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{entry.driverName}</span>
                              </div>
                            )}

                            {((!readOnly && entry?.boundary) || entry?.cashbond) ? (
                              <div className="flex items-center justify-between gap-1 text-[10px] font-medium tabular-nums">
                                {!readOnly && entry && entry.boundary > 0 ? (
                                  <span className="text-emerald-400 truncate">
                                    {formatPhp(entry.boundary)}
                                  </span>
                                ) : (
                                  <span />
                                )}
                                {entry && entry.cashbond > 0 && (
                                  <span className="px-1 py-0.2 rounded bg-amber-500/15 text-amber-300 shrink-0">
                                    +{formatPhp(entry.cashbond)}
                                  </span>
                                )}
                              </div>
                            ) : null}

                            {!readOnly && dayShort > 0 && (
                              <div className="px-1 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px] font-medium tabular-nums truncate">
                                Short {formatPhp(dayShort)}
                              </div>
                            )}

                            {!readOnly && dayExpensesTotal > 0 && (
                              <div className="px-1 py-0.2 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-medium tabular-nums truncate">
                                -{formatPhp(dayExpensesTotal)} exp
                              </div>
                            )}

                            {!readOnly && entry?.note && (
                              <div className="text-[10px] text-zinc-400 line-clamp-1 leading-tight">
                                {entry.note}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}

              {Array.from({ length: trailingBlanks }).map((_, idx) => (
                <div
                  key={`trail-${idx}`}
                  className="min-h-[94px] md:min-h-[108px] rounded-lg bg-zinc-950/30 border border-zinc-900/60"
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      {editingDateIso !== null && (!readOnly || isWednesdayIso(editingDateIso)) && (
        <TaxiDayModal
          key={editingDateIso}
          isOpen
          readOnly={readOnly}
          dateIso={editingDateIso}
          existingEntry={daysByDate.get(editingDateIso) ?? null}
          drivers={drivers}
          driverBalances={driverBalances}
          dayExpenses={expensesByDate.get(editingDateIso) ?? []}
          latestOdometer={latestOdometer}
          previousDriverId={previousDriverIdForEditingDate}
          defaultBoundary={defaultBoundary}
          defaultCashbond={defaultCashbond}
          onNavigateDate={(nextDateIso) => {
            setEditingDateIso(nextDateIso);
            const nextMonthStart = startOfMonth(parseISO(nextDateIso));
            if (format(nextMonthStart, 'yyyy-MM') !== format(displayMonth, 'yyyy-MM')) {
              setDisplayMonth(nextMonthStart);
            }
          }}
          onClose={() => setEditingDateIso(null)}
          onSaved={() => loadTaxiState()}
          onUnauthorized={onUnauthorized}
        />
      )}

      {!readOnly && isQuickFillOpen && (
        <TaxiQuickFillModal
          isOpen
          drivers={drivers}
          daysByDate={daysByDate}
          driverBalances={driverBalances}
          defaultBoundary={defaultBoundary}
          defaultCashbond={defaultCashbond}
          initialStartDate={
            unloggedPastDates.length > 0
              ? unloggedPastDates[0]
              : format(monthStart, 'yyyy-MM-dd')
          }
          initialEndDate={
            unloggedPastDates.length > 0
              ? unloggedPastDates[unloggedPastDates.length - 1]
              : todayIso
          }
          onClose={() => setIsQuickFillOpen(false)}
          onSaved={() => loadTaxiState()}
          onUnauthorized={onUnauthorized}
        />
      )}

      {!readOnly && isStaffAccountsOpen && (
        <TaxiStaffAccountsModal
          isOpen
          drivers={drivers}
          onClose={() => setIsStaffAccountsOpen(false)}
          onUnauthorized={onUnauthorized}
        />
      )}
    </div>
  );
};
