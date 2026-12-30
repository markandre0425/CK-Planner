import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CalendarPlus,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Droplets,
  Gauge,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  TaxiDayEntry,
  TaxiDriver,
  TaxiExpense,
  TaxiPettyCashEntry,
  TaxiSettings,
} from '../types.js';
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
import { computePettyCashSummary, TaxiPettyCashPanel } from './TaxiPettyCashPanel.js';
import { TaxiStaffMaintenancePanel } from './TaxiStaffMaintenancePanel.js';
import { TaxiStaffAccountsModal } from './TaxiStaffAccountsModal.js';
import { TaxiQuickFillModal } from './TaxiQuickFillModal.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';
import { downloadTaxiMonthlyCsv } from '../utils/exportTaxiCsv.js';
import { computeOilChangeForecast } from '../utils/taxiOilChangeForecast.js';

interface TaxiPlannerProps {
  readOnly?: boolean;
  refreshKey: number;
  onLoadingChange?: (loading: boolean) => void;
  onUnauthorized?: () => void;
}

type TaxiWorkspaceTab = 'calendar' | 'drivers' | 'expenses';
type CalendarViewMode = 'grid' | 'agenda';
type AgendaFilter = 'all' | 'unlogged' | 'wednesday' | 'issues';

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

  const [activeTab, setActiveTab] = useState<TaxiWorkspaceTab>('calendar');
  const [calendarView, setCalendarView] = useState<CalendarViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'grid'
  );
  const [agendaFilter, setAgendaFilter] = useState<AgendaFilter>('all');

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isMoreMenuOpen]);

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

  const { latestOdometer, odometerDeltaByDate, odometerReadings } = useMemo(() => {
    const readings = days
      .filter(
        (dayEntry): dayEntry is TaxiDayEntry & { odometerReading: number } =>
          isWednesdayIso(dayEntry.date) &&
          typeof dayEntry.odometerReading === 'number' &&
          Number.isFinite(dayEntry.odometerReading)
      )
      .sort((left, right) => left.date.localeCompare(right.date));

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
      odometerReadings: readings.map((item) => ({
        date: item.date,
        reading: item.odometerReading,
      })),
      latestOdometer: lastEntry
        ? {
            date: lastEntry.date,
            reading: lastEntry.odometerReading,
            deltaKm: deltaMap.get(lastEntry.date) ?? null,
          }
        : null,
    };
  }, [days]);

  const oilChangeForecast = useMemo(
    () =>
      computeOilChangeForecast({
        readings: odometerReadings,
        latestOdometer,
        lastPmsOdometer: taxiSettings.lastPmsOdometer,
        pmsIntervalKm: taxiSettings.pmsIntervalKm,
      }),
    [odometerReadings, latestOdometer, taxiSettings.lastPmsOdometer, taxiSettings.pmsIntervalKm]
  );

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
  const oilChangeMarkerDateIso = oilChangeForecast
    ? oilChangeForecast.remainingKm <= 0
      ? todayIso
      : oilChangeForecast.estimatedDateIso
    : null;
  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const prevMonthDate = subMonths(displayMonth, 1);
  const prevMonthPrefix = format(prevMonthDate, 'yyyy-MM');
  const prevMonthLabel = format(prevMonthDate, 'MMM');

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

  const unloggedSet = useMemo(() => new Set(unloggedPastDates), [unloggedPastDates]);

  const kpi = useMemo(() => {
    let monthIncome = 0;
    let prevIncome = 0;
    let monthDaysLogged = 0;
    let monthExpenses = 0;
    let prevExpenses = 0;
    let pendingCount = 0;
    let unsettledShorts = 0;

    for (const entry of days) {
      if (isWednesdayIso(entry.date)) continue;
      if (selectedDriverId !== 'all' && entry.driverId !== selectedDriverId) continue;
      const bAmt = Math.max(0, entry.boundary || 0);
      if (entry.date.startsWith(monthPrefix)) {
        monthIncome += bAmt;
        if (bAmt > 0 || entry.driverId) monthDaysLogged += 1;
        unsettledShorts += getDayBoundaryShort(entry);
      } else if (entry.date.startsWith(prevMonthPrefix)) {
        prevIncome += bAmt;
      }
    }

    for (const exp of expenses) {
      if (exp.status === 'pending') {
        pendingCount += 1;
        continue;
      }
      if (exp.status === 'rejected') continue;
      const amt = Math.max(0, exp.amount || 0);
      if (exp.date.startsWith(monthPrefix)) monthExpenses += amt;
      else if (exp.date.startsWith(prevMonthPrefix)) prevExpenses += amt;
    }

    const monthNet = monthIncome - monthExpenses;
    const prevNet = prevIncome - prevExpenses;
    const hasPrev = prevIncome > 0 || prevExpenses > 0;
    const netDelta = monthNet - prevNet;
    const pettySummary = computePettyCashSummary(
      pettyCash,
      expenses,
      taxiSettings.pettyCashLowThreshold
    );

    const totalCashbond = drivers
      .filter((driver) => selectedDriverId === 'all' || driver.id === selectedDriverId)
      .reduce((sum, driver) => sum + computeDriverCashbond(driver, days).balance, 0);

    const pmsTone: 'ok' | 'soon' | 'overdue' | 'unset' = oilChangeForecast
      ? oilChangeForecast.tone
      : 'unset';
    const pmsText = oilChangeForecast
      ? oilChangeForecast.remainingKm <= 0
        ? `Overdue ${Math.abs(oilChangeForecast.remainingKm).toLocaleString('en-PH')} km · due ${oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km`
        : `${oilChangeForecast.remainingKm.toLocaleString('en-PH')} km left · due ${oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km`
      : 'No PMS set';

    const todayStart = startOfDay(new Date());
    const urgentRenewal = (
      [
        { label: 'LTO', date: taxiSettings.ltoExpiry },
        { label: 'Franchise', date: taxiSettings.franchiseExpiry },
        { label: 'Insurance', date: taxiSettings.insuranceExpiry },
      ] as const
    )
      .filter((item): item is { label: 'LTO' | 'Franchise' | 'Insurance'; date: string } =>
        Boolean(item.date)
      )
      .map((item) => ({
        label: item.label,
        daysLeft: differenceInCalendarDays(parseISO(item.date), todayStart),
      }))
      .filter((item) => item.daysLeft <= 30)
      .sort((left, right) => left.daysLeft - right.daysLeft)[0] ?? null;

    return {
      monthIncome,
      monthExpenses,
      monthNet,
      monthDaysLogged,
      hasPrev,
      netDelta,
      pendingCount,
      unsettledShorts,
      pettySummary,
      totalCashbond,
      pmsTone,
      pmsText,
      urgentRenewal,
    };
  }, [days, expenses, pettyCash, drivers, selectedDriverId, monthPrefix, prevMonthPrefix, taxiSettings, oilChangeForecast]);

  const agendaDays = useMemo(() => {
    const ordered = [...calendarDays];
    return ordered.filter((dayDate) => {
      const iso = format(dayDate, 'yyyy-MM-dd');
      const isWed = isWednesdayIso(iso);
      const entry = daysByDate.get(iso) ?? null;
      const dayExpenses = expensesByDate.get(iso) ?? [];
      const dayShort = entry ? getDayBoundaryShort(entry) : 0;

      if (agendaFilter === 'unlogged') return unloggedSet.has(iso);
      if (agendaFilter === 'wednesday') return isWed;
      if (agendaFilter === 'issues') return dayShort > 0 || dayExpenses.length > 0;
      return true;
    });
  }, [calendarDays, agendaFilter, daysByDate, expensesByDate, unloggedSet]);

  const tabs: Array<{
    id: TaxiWorkspaceTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number | string;
    badgeTone?: 'amber' | 'rose' | 'teal';
  }> = readOnly
    ? [
        {
          id: 'calendar',
          label: 'Schedule & Checks',
          shortLabel: 'Calendar',
          icon: <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />,
        },
        {
          id: 'drivers',
          label: 'Cashbond & Drivers',
          shortLabel: 'Cashbond',
          icon: <Users className="w-3.5 h-3.5" aria-hidden="true" />,
        },
        {
          id: 'expenses',
          label: 'Maintenance',
          shortLabel: 'Maintenance',
          icon: <Wrench className="w-3.5 h-3.5" aria-hidden="true" />,
          badge: kpi.pendingCount > 0 ? kpi.pendingCount : undefined,
          badgeTone: 'amber',
        },
      ]
    : [
        {
          id: 'calendar',
          label: 'Calendar',
          shortLabel: 'Calendar',
          icon: <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />,
          badge: unloggedPastDates.length > 0 ? unloggedPastDates.length : undefined,
          badgeTone: 'amber',
        },
        {
          id: 'drivers',
          label: 'Cashbond & Drivers',
          shortLabel: 'Drivers',
          icon: <Users className="w-3.5 h-3.5" aria-hidden="true" />,
          badge: kpi.unsettledShorts > 0 ? '!' : undefined,
          badgeTone: 'amber',
        },
        {
          id: 'expenses',
          label: 'Expenses & Petty Cash',
          shortLabel: 'Expenses',
          icon: <Wallet className="w-3.5 h-3.5" aria-hidden="true" />,
          badge:
            kpi.pendingCount > 0
              ? kpi.pendingCount
              : kpi.pettySummary.negative || kpi.pettySummary.lowBalance
              ? 'Low'
              : undefined,
          badgeTone: kpi.pettySummary.negative ? 'rose' : kpi.pendingCount > 0 ? 'amber' : 'teal',
        },
      ];

  return (
    <div className="space-y-4">
      {errorMessage && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3"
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

      {/* Compact Command KPI Strip */}
      {!readOnly && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('drivers')}
            className="text-left group bg-[#111113] hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 rounded-xl p-3 sm:p-3.5 transition-colors"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
              <span>{format(displayMonth, 'MMM')} Net</span>
              {kpi.hasPrev &&
                (kpi.netDelta >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                ))}
            </div>
            <div
              className={`mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums ${
                kpi.monthNet < 0 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {formatPhp(kpi.monthNet)}
            </div>
            <div className="mt-0.5 text-[10px] text-zinc-500 tabular-nums truncate">
              In {formatPhp(kpi.monthIncome)} · Exp {formatPhp(kpi.monthExpenses)}
              {kpi.hasPrev ? ` · vs ${prevMonthLabel}` : ''}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`text-left group bg-[#111113] hover:bg-zinc-900/80 border rounded-xl p-3 sm:p-3.5 transition-colors ${
              kpi.pettySummary.negative
                ? 'border-rose-500/40 hover:border-rose-500/60'
                : kpi.pettySummary.lowBalance
                ? 'border-amber-500/40 hover:border-amber-500/60'
                : 'border-zinc-800/80 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Wallet className="w-3 h-3 text-teal-400" aria-hidden="true" />
                Petty Cash
              </span>
              {kpi.pettySummary.negative ? (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[9px] font-semibold">
                  NEG
                </span>
              ) : kpi.pettySummary.lowBalance ? (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] font-semibold">
                  LOW
                </span>
              ) : null}
            </div>
            <div
              className={`mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums ${
                kpi.pettySummary.negative
                  ? 'text-rose-400'
                  : kpi.pettySummary.lowBalance
                  ? 'text-amber-300'
                  : 'text-teal-300'
              }`}
            >
              {formatPhp(kpi.pettySummary.balance)}
            </div>
            <div className="mt-0.5 text-[10px] text-zinc-500 tabular-nums truncate">
              {kpi.pendingCount > 0
                ? `${kpi.pendingCount} pending review`
                : `Alert ≤ ${formatPhp(taxiSettings.pettyCashLowThreshold)}`}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('calendar');
              if (unloggedPastDates.length > 0) {
                setEditingDateIso(unloggedPastDates[0]);
              }
            }}
            className={`text-left group bg-[#111113] hover:bg-zinc-900/80 border rounded-xl p-3 sm:p-3.5 transition-colors ${
              unloggedPastDates.length > 0
                ? 'border-amber-500/35 hover:border-amber-500/55'
                : 'border-zinc-800/80 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
              <span>Cashbond &amp; Logs</span>
              {unloggedPastDates.length > 0 && (
                <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              )}
            </div>
            <div className="mt-1 text-lg sm:text-xl font-semibold tracking-tight text-amber-300 tabular-nums">
              {formatPhp(kpi.totalCashbond)}
            </div>
            <div className="mt-0.5 text-[10px] text-zinc-500 tabular-nums truncate">
              {unloggedPastDates.length > 0 ? (
                <span className="text-amber-300 font-medium">
                  {unloggedPastDates.length} missed {unloggedPastDates.length === 1 ? 'day' : 'days'}
                </span>
              ) : (
                `${kpi.monthDaysLogged}d logged this month`
              )}
              {kpi.unsettledShorts > 0 ? ` · ${formatPhp(kpi.unsettledShorts)} short` : ''}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('expenses')}
            className={`text-left group bg-[#111113] hover:bg-zinc-900/80 border rounded-xl p-3 sm:p-3.5 transition-colors ${
              kpi.pmsTone === 'overdue' || (kpi.urgentRenewal && kpi.urgentRenewal.daysLeft < 0)
                ? 'border-rose-500/40 hover:border-rose-500/60'
                : kpi.pmsTone === 'soon' || kpi.urgentRenewal
                ? 'border-amber-500/35 hover:border-amber-500/55'
                : 'border-zinc-800/80 hover:border-zinc-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <Gauge className="w-3 h-3 text-sky-400" aria-hidden="true" />
                Fleet Status
              </span>
              {oilChangeForecast ? (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-semibold tabular-nums shrink-0 ${
                    oilChangeForecast.tone === 'overdue'
                      ? 'bg-rose-500/15 text-rose-300'
                      : oilChangeForecast.tone === 'soon'
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'bg-sky-500/15 text-sky-300'
                  }`}
                >
                  {oilChangeForecast.remainingKm <= 0
                    ? 'Oil Overdue'
                    : oilChangeForecast.estimatedDateIso
                    ? `Oil ~${format(parseISO(oilChangeForecast.estimatedDateIso), 'MMM d')}`
                    : `${oilChangeForecast.progressPct}%`}
                </span>
              ) : (kpi.pmsTone === 'overdue' || kpi.pmsTone === 'soon' || kpi.urgentRenewal) ? (
                <AlertTriangle
                  className={`w-3.5 h-3.5 shrink-0 ${
                    kpi.pmsTone === 'overdue' ||
                    (kpi.urgentRenewal && kpi.urgentRenewal.daysLeft < 0)
                      ? 'text-rose-400'
                      : 'text-amber-400'
                  }`}
                  aria-hidden="true"
                />
              ) : null}
            </div>
            <div
              className={`mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums truncate ${
                kpi.pmsTone === 'overdue'
                  ? 'text-rose-400'
                  : kpi.pmsTone === 'soon'
                  ? 'text-amber-300'
                  : 'text-zinc-100'
              }`}
            >
              {latestOdometer
                ? `${latestOdometer.reading.toLocaleString('en-PH')} km`
                : 'No Odo'}
            </div>
            <div className="mt-0.5 text-[10px] text-zinc-500 tabular-nums truncate">
              {kpi.urgentRenewal
                ? `${kpi.urgentRenewal.label} ${
                    kpi.urgentRenewal.daysLeft < 0
                      ? `exp ${Math.abs(kpi.urgentRenewal.daysLeft)}d ago`
                      : `in ${kpi.urgentRenewal.daysLeft}d`
                  }`
                : kpi.pmsText}
            </div>
            {oilChangeForecast && (
              <div className="mt-1.5 h-1 w-full rounded-full bg-zinc-900 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    oilChangeForecast.tone === 'overdue'
                      ? 'bg-rose-500'
                      : oilChangeForecast.tone === 'soon'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                  }`}
                  style={{ width: `${oilChangeForecast.progressPct}%` }}
                />
              </div>
            )}
          </button>
        </div>
      )}

      {/* Workspace Sub-Tab Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5 overflow-x-auto no-scrollbar">
        <div
          role="tablist"
          aria-label="Taxi workspace sections"
          className="inline-flex items-center gap-1 bg-zinc-950/90 border border-zinc-800/90 p-1 rounded-xl shrink-0"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const badgeClass =
              tab.badgeTone === 'rose'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/35'
                : tab.badgeTone === 'teal'
                ? 'bg-teal-500/20 text-teal-300 border-teal-500/35'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/35';

            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  isActive
                    ? 'bg-zinc-800 text-zinc-50 shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/70'
                }`}
              >
                {tab.icon}
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full border text-[10px] font-semibold tabular-nums leading-4 ${badgeClass}`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(!readOnly || isWednesdayIso(todayIso)) && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('calendar');
                setDisplayMonth(startOfMonth(new Date()));
                setEditingDateIso(todayIso);
              }}
              title={
                isWednesdayIso(todayIso)
                  ? 'Log today coding day odometer or note'
                  : 'Log today taxi boundary'
              }
              className="px-3 py-1.5 text-xs font-semibold text-zinc-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors inline-flex items-center gap-1.5 shrink-0 shadow-sm"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Log Today</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Calendar (Grid + Mobile-First Agenda) */}
      {activeTab === 'calendar' && (
        <div className="bg-[#111113] border border-zinc-800/80 rounded-2xl p-3.5 sm:p-5 space-y-4">
          {/* Streamlined Calendar Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-800/70">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-50 min-w-[132px]">
                  {format(displayMonth, 'MMMM yyyy')}
                </h2>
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
                <button
                  type="button"
                  onClick={() => setDisplayMonth(startOfMonth(new Date()))}
                  className="px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-zinc-50 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors"
                >
                  Today
                </button>
              </div>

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
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2">
              {/* Grid vs Agenda Toggle */}
              <div
                role="group"
                aria-label="Calendar layout mode"
                className="inline-flex items-center bg-zinc-950 p-0.5 rounded-lg border border-zinc-800"
              >
                <button
                  type="button"
                  onClick={() => setCalendarView('grid')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    calendarView === 'grid'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCalendarView('agenda')}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                    calendarView === 'agenda'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Agenda</span>
                </button>
              </div>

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

              {!readOnly && (
                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isMoreMenuOpen}
                    onClick={() => {
                      setIsMoreMenuOpen((prev) => !prev);
                      setDefaultSettingError(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                      isMoreMenuOpen
                        ? 'bg-zinc-800 border-zinc-600 text-zinc-50'
                        : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-50'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">More</span>
                  </button>

                  {isMoreMenuOpen && (
                    <div
                      role="menu"
                      className="absolute right-0 mt-1.5 w-64 rounded-xl border border-zinc-800 bg-[#141417] shadow-2xl p-2.5 z-40 space-y-2.5"
                    >
                      <div className="space-y-1.5">
                        <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                          Default Daily Rates
                        </div>
                        {activeEditingDefaultField ? (
                          <form onSubmit={handleSaveDefaultSetting} className="space-y-1.5 px-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-medium text-zinc-400 capitalize shrink-0">
                                {editingDefaultField}:
                              </span>
                              <div className="relative flex-1">
                                <span
                                  className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-zinc-500 pointer-events-none"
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
                                  className="w-full pl-5 pr-2 py-1 rounded-md bg-zinc-950 border border-emerald-500/60 text-xs text-zinc-100 focus:outline-none focus:border-emerald-400 tabular-nums"
                                />
                              </div>
                            </div>
                            {defaultSettingError && (
                              <p className="text-[11px] text-rose-400">{defaultSettingError}</p>
                            )}
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                disabled={isSavingDefaultSetting}
                                onClick={() => {
                                  setEditingDefaultField(null);
                                  setDefaultSettingError(null);
                                }}
                                className="px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={isSavingDefaultSetting}
                                className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11px] font-semibold disabled:opacity-50"
                              >
                                {isSavingDefaultSetting ? '...' : 'Save'}
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDefaultSettingInput(String(defaultBoundary));
                                setDefaultSettingError(null);
                                setEditingDefaultField('boundary');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-left transition-colors"
                            >
                              <div className="text-[10px] text-zinc-500 flex items-center justify-between">
                                <span>Boundary</span>
                                <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
                              </div>
                              <div className="text-xs font-semibold text-emerald-400 tabular-nums mt-0.5">
                                {formatPhp(defaultBoundary)}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDefaultSettingInput(String(defaultCashbond));
                                setDefaultSettingError(null);
                                setEditingDefaultField('cashbond');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-left transition-colors"
                            >
                              <div className="text-[10px] text-zinc-500 flex items-center justify-between">
                                <span>Cashbond</span>
                                <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
                              </div>
                              <div className="text-xs font-semibold text-amber-300 tabular-nums mt-0.5">
                                {formatPhp(defaultCashbond)}
                              </div>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-zinc-800/80 pt-2 space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            setIsStaffAccountsOpen(true);
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-900 text-xs font-medium text-zinc-200 flex items-center gap-2 transition-colors"
                        >
                          <Users className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                          <span>Staff Login Accounts</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            downloadTaxiMonthlyCsv({ displayMonth, days, expenses, pettyCash });
                          }}
                          className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-900 text-xs font-medium text-zinc-200 flex items-center gap-2 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          <span>Export {format(displayMonth, 'MMM yyyy')} CSV</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Minimal Legend Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400" aria-hidden="true" />
                {readOnly ? 'Coding Day (Wed)' : 'Coding (Wed) / Exp'}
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
              {oilChangeMarkerDateIso && oilChangeForecast && (
                <button
                  type="button"
                  onClick={() => {
                    setDisplayMonth(startOfMonth(parseISO(oilChangeMarkerDateIso)));
                  }}
                  className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium transition-colors"
                >
                  <Droplets className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {oilChangeForecast.remainingKm <= 0
                      ? 'Oil Overdue'
                      : `Est. Oil Change (${format(parseISO(oilChangeMarkerDateIso), 'MMM d')})`}
                  </span>
                </button>
              )}
            </div>

            {calendarView === 'agenda' && (
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['all', 'All'],
                    ...(!readOnly ? [['unlogged', `Missed (${unloggedPastDates.length})`]] : []),
                    ['wednesday', 'Coding'],
                    ...(!readOnly ? [['issues', 'Short / Exp']] : []),
                  ] as Array<[AgendaFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAgendaFilter(key)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition-colors ${
                      agendaFilter === key
                        ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                        : 'bg-zinc-950 border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {calendarView === 'agenda' ? (
            /* Mobile-First Agenda Day List */
            <div className="space-y-1.5">
              {agendaDays.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-xl">
                  No days match this filter for {format(displayMonth, 'MMMM yyyy')}.
                </div>
              ) : (
                agendaDays.map((dayItem) => {
                  const dayIso = format(dayItem, 'yyyy-MM-dd');
                  const entry = daysByDate.get(dayIso) ?? null;
                  const dayExpenses = expensesByDate.get(dayIso) ?? [];
                  const dayExpensesTotal = dayExpenses.reduce(
                    (sum, exp) => sum + Math.max(0, exp.amount || 0),
                    0
                  );
                  const dayShort = entry ? getDayBoundaryShort(entry) : 0;
                  const isWednesday = isWednesdayIso(dayIso);
                  const isTodayDate = dayIso === todayIso;
                  const isMissed = unloggedSet.has(dayIso);
                  const isOilChangeDate = Boolean(
                    oilChangeMarkerDateIso && dayIso === oilChangeMarkerDateIso
                  );
                  const isCellInteractive = !readOnly || isWednesday;
                  const driverTheme = entry?.driverId
                    ? getDriverColor(entry.driverId, drivers)
                    : null;

                  return (
                    <button
                      key={dayIso}
                      type="button"
                      disabled={!isCellInteractive}
                      onClick={() => {
                        if (isCellInteractive) setEditingDateIso(dayIso);
                      }}
                      className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border transition-colors relative overflow-hidden ${
                        !isCellInteractive ? 'cursor-default' : ''
                      } ${
                        isOilChangeDate
                          ? oilChangeForecast?.tone === 'overdue'
                            ? 'border-dashed border-rose-500/70 bg-rose-500/[0.08]'
                            : oilChangeForecast?.tone === 'soon'
                            ? 'border-dashed border-amber-400/70 bg-amber-500/[0.07]'
                            : 'border-dashed border-sky-400/65 bg-sky-500/[0.06]'
                          : isWednesday
                          ? 'bg-rose-950/20 border-rose-500/25 hover:border-rose-500/50'
                          : isTodayDate
                          ? 'bg-zinc-900/95 border-emerald-500/50'
                          : isMissed
                          ? 'bg-amber-500/[0.04] border-amber-500/25 hover:border-amber-500/50'
                          : entry?.driverName || dayExpensesTotal > 0
                          ? 'bg-zinc-900/75 border-zinc-800 hover:border-zinc-700'
                          : 'bg-zinc-950/50 border-zinc-800/60 hover:border-zinc-700'
                      }`}
                    >
                      {driverTheme && !isWednesday && (
                        <span
                          className={`absolute left-0 top-0 bottom-0 w-1 ${driverTheme.dot}`}
                          aria-hidden="true"
                        />
                      )}
                      {isWednesday && (
                        <span
                          className="absolute left-0 top-0 bottom-0 w-1 bg-rose-500/70"
                          aria-hidden="true"
                        />
                      )}

                      <div className="flex items-center gap-3 min-w-0 pl-1">
                        <div className="w-10 shrink-0 text-center">
                          <div
                            className={`text-[10px] font-semibold uppercase tracking-wide ${
                              isWednesday
                                ? 'text-rose-400'
                                : isTodayDate
                                ? 'text-emerald-400'
                                : 'text-zinc-500'
                            }`}
                          >
                            {format(dayItem, 'EEE')}
                          </div>
                          <div
                            className={`text-base font-semibold tabular-nums leading-tight ${
                              isTodayDate
                                ? 'text-emerald-300'
                                : isWednesday
                                ? 'text-rose-200'
                                : 'text-zinc-100'
                            }`}
                          >
                            {format(dayItem, 'd')}
                          </div>
                        </div>

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isWednesday ? (
                              <span className="text-xs font-medium text-rose-300">
                                Coding Day · Blocked
                              </span>
                            ) : entry?.driverName ? (
                              <span className="text-xs font-semibold text-zinc-100 truncate">
                                {entry.driverName}
                              </span>
                            ) : isMissed ? (
                              <span className="text-xs font-medium text-amber-300">
                                Unlogged day
                              </span>
                            ) : (
                              <span className="text-xs text-zinc-500">Open</span>
                            )}
                            {isTodayDate && (
                              <span className="text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                                Today
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-400">
                            {isOilChangeDate && oilChangeForecast && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold tabular-nums ${
                                  oilChangeForecast.tone === 'overdue'
                                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                                    : oilChangeForecast.tone === 'soon'
                                    ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                                    : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                                }`}
                              >
                                <Droplets className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span>
                                  {oilChangeForecast.remainingKm <= 0
                                    ? 'Oil Change Overdue'
                                    : `Est. Oil Change · ${oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km`}
                                </span>
                              </span>
                            )}
                            {isWednesday && typeof entry?.odometerReading === 'number' && (
                              <span className="inline-flex items-center gap-1 text-sky-300 tabular-nums">
                                <Gauge className="w-2.5 h-2.5" aria-hidden="true" />
                                {entry.odometerReading.toLocaleString('en-PH')} km
                                {odometerDeltaByDate.has(dayIso) &&
                                  ` (+${odometerDeltaByDate.get(dayIso)?.toLocaleString('en-PH')})`}
                              </span>
                            )}
                            {!readOnly && dayExpensesTotal > 0 && (
                              <span className="text-rose-300 tabular-nums">
                                -{formatPhp(dayExpensesTotal)} exp
                              </span>
                            )}
                            {!readOnly && dayShort > 0 && (
                              <span className="text-amber-300 tabular-nums">
                                Short {formatPhp(dayShort)}
                              </span>
                            )}
                            {!isWednesday && !readOnly && entry?.note && (
                              <span className="truncate max-w-[180px] text-zinc-500">
                                {entry.note}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 space-y-0.5 tabular-nums">
                        {!isWednesday && !readOnly && entry && entry.boundary > 0 && (
                          <div className="text-xs font-semibold text-emerald-400">
                            {formatPhp(entry.boundary)}
                          </div>
                        )}
                        {!isWednesday && entry && entry.cashbond > 0 && (
                          <div className="text-[10px] font-medium text-amber-300">
                            +{formatPhp(entry.cashbond)} bond
                          </div>
                        )}
                        {isCellInteractive && !entry?.driverName && !isWednesday && (
                          <Plus className="w-4 h-4 text-zinc-600 ml-auto" aria-hidden="true" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            /* Upgraded 7-Column Calendar Grid */
            <div className="overflow-x-auto -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
              <div className="min-w-[640px] space-y-1.5">
                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wider pb-1">
                  {WEEKDAYS.map((day) => (
                    <span
                      key={day}
                      className={day === 'Wed' ? 'text-rose-400/90' : 'text-zinc-500'}
                    >
                      {day}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {Array.from({ length: leadingBlanks }).map((_, idx) => (
                    <div
                      key={`lead-${idx}`}
                      className="min-h-[96px] md:min-h-[110px] rounded-xl bg-zinc-950/30 border border-zinc-900/50"
                      aria-hidden="true"
                    />
                  ))}

                  {calendarDays.map((dayItem) => {
                    const dayIso = format(dayItem, 'yyyy-MM-dd');
                    const entry = daysByDate.get(dayIso) ?? null;
                    const dayExpenses = expensesByDate.get(dayIso) ?? [];
                    const dayExpensesTotal = dayExpenses.reduce(
                      (sum, exp) => sum + Math.max(0, exp.amount || 0),
                      0
                    );
                    const dayShort = entry ? getDayBoundaryShort(entry) : 0;
                    const isWednesday = isWednesdayIso(dayIso);
                    const isTodayDate = dayIso === todayIso;
                    const isMissed = unloggedSet.has(dayIso);
                    const isOilChangeDate = Boolean(
                      oilChangeMarkerDateIso && dayIso === oilChangeMarkerDateIso
                    );
                    const oilChangeBadgeClass =
                      oilChangeForecast?.tone === 'overdue'
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-200'
                        : oilChangeForecast?.tone === 'soon'
                        ? 'bg-amber-500/20 border-amber-400/55 text-amber-200'
                        : 'bg-sky-500/20 border-sky-400/50 text-sky-200';
                    const oilChangeCellClass =
                      oilChangeForecast?.tone === 'overdue'
                        ? 'border-dashed border-rose-500/70 bg-rose-500/[0.08]'
                        : oilChangeForecast?.tone === 'soon'
                        ? 'border-dashed border-amber-400/70 bg-amber-500/[0.07]'
                        : 'border-dashed border-sky-400/65 bg-sky-500/[0.06]';
                    const isCellInteractive = !readOnly || isWednesday;
                    const wednesdayNotes = entry?.wednesdayNotes ?? [];
                    const isDimmedByFilter =
                      !isWednesday &&
                      selectedDriverId !== 'all' &&
                      entry !== null &&
                      entry.driverId !== selectedDriverId;

                    const driverTheme =
                      !isWednesday && entry?.driverId
                        ? getDriverColor(entry.driverId, drivers)
                        : null;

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
                        className={`group relative overflow-hidden text-left min-h-[96px] md:min-h-[110px] p-2 rounded-xl border transition-all flex flex-col justify-between ${
                          !isCellInteractive ? 'cursor-default' : ''
                        } ${
                          isOilChangeDate
                            ? oilChangeCellClass
                            : isWednesday
                            ? 'bg-rose-950/20 border-rose-500/25 hover:border-rose-500/50'
                            : hasContent
                            ? `bg-zinc-900/90 border-zinc-700/80 ${readOnly ? '' : 'hover:border-zinc-500'}`
                            : isMissed
                            ? 'bg-amber-500/[0.03] border-amber-500/25 hover:border-amber-500/50'
                            : `bg-zinc-950/60 border-zinc-800/60 ${readOnly ? '' : 'hover:border-zinc-700 hover:bg-zinc-900/40'}`
                        } ${isTodayDate ? 'ring-1 ring-emerald-400/80' : ''}`}
                      >
                        {driverTheme && !isDimmedByFilter && (
                          <span
                            className={`absolute left-0 top-0 bottom-0 w-1 ${driverTheme.dot}`}
                            aria-hidden="true"
                          />
                        )}

                        <div className="flex items-center justify-between gap-1 w-full pl-0.5">
                          <span
                            className={`text-xs font-medium tabular-nums ${
                              isTodayDate
                                ? 'text-emerald-300 font-semibold'
                                : isWednesday
                                ? 'text-rose-300'
                                : isMissed
                                ? 'text-amber-300'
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
                            <span className="text-[10px] font-medium text-emerald-300 bg-emerald-500/15 px-1.5 py-0.5 rounded">
                              Today
                            </span>
                          ) : isMissed ? (
                            <span className="text-[9px] font-medium text-amber-300/90 bg-amber-500/10 px-1.5 py-0.5 rounded">
                              Miss
                            </span>
                          ) : !readOnly ? (
                            <Plus
                              className="w-3 h-3 text-zinc-600 opacity-30 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>

                        {isWednesday ? (
                          <div className="mt-1.5 w-full space-y-1 pl-0.5">
                            {isOilChangeDate && oilChangeForecast && (
                              <div
                                title={`Projected oil change at ${oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km`}
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums truncate flex items-center gap-1 ${oilChangeBadgeClass}`}
                              >
                                <Droplets className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {oilChangeForecast.remainingKm <= 0
                                    ? 'Oil Overdue'
                                    : 'Est. Oil Change'}
                                </span>
                              </div>
                            )}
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
                            {!isOilChangeDate &&
                              wednesdayNotes.length === 0 &&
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
                            className={`space-y-1 mt-1.5 w-full pl-0.5 ${
                              isDimmedByFilter ? 'opacity-30' : ''
                            }`}
                          >
                            {isOilChangeDate && oilChangeForecast && (
                              <div
                                title={`Projected oil change at ${oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km`}
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold tabular-nums truncate flex items-center gap-1 ${oilChangeBadgeClass}`}
                              >
                                <Droplets className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  {oilChangeForecast.remainingKm <= 0
                                    ? 'Oil Overdue'
                                    : 'Est. Oil Change'}
                                </span>
                              </div>
                            )}
                            {isLoading && days.length === 0 ? (
                              <div className="h-4 w-full bg-zinc-800/60 rounded animate-pulse" />
                            ) : (
                              <>
                                {entry?.driverName && (
                                  <div className="text-[11px] font-semibold text-zinc-100 truncate">
                                    {entry.driverName}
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
                                      <span className="px-1 rounded bg-amber-500/15 text-amber-300 shrink-0">
                                        +{formatPhp(entry.cashbond)}
                                      </span>
                                    )}
                                  </div>
                                ) : null}

                                {!readOnly && dayShort > 0 && (
                                  <div className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px] font-medium tabular-nums truncate">
                                    Short {formatPhp(dayShort)}
                                  </div>
                                )}

                                {!readOnly && dayExpensesTotal > 0 && (
                                  <div className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[10px] font-medium tabular-nums truncate">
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
                      className="min-h-[96px] md:min-h-[110px] rounded-xl bg-zinc-950/30 border border-zinc-900/50"
                      aria-hidden="true"
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Cashbond & Drivers */}
      {activeTab === 'drivers' && (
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
      )}

      {/* Tab 3: Expenses & Petty Cash (or Staff Maintenance) */}
      {activeTab === 'expenses' && (
        <div className="space-y-4">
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
              oilChangeForecast={oilChangeForecast}
              onStateChanged={() => loadTaxiState()}
              onUnauthorized={onUnauthorized}
            />
          ) : (
            <TaxiExpensesPanel
              expenses={expenses}
              displayMonth={displayMonth}
              latestOdometer={latestOdometer}
              settings={taxiSettings}
              oilChangeForecast={oilChangeForecast}
              onJumpToDate={(targetDateIso) => {
                setActiveTab('calendar');
                setDisplayMonth(startOfMonth(parseISO(targetDateIso)));
                if (!readOnly || isWednesdayIso(targetDateIso)) {
                  setEditingDateIso(targetDateIso);
                }
              }}
              onStateChanged={() => loadTaxiState()}
              onUnauthorized={onUnauthorized}
            />
          )}
        </div>
      )}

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
          oilChangeForecast={oilChangeForecast}
          isProjectedOilChangeDate={Boolean(
            oilChangeMarkerDateIso && editingDateIso === oilChangeMarkerDateIso
          )}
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
