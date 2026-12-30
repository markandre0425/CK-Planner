import React, { useEffect, useRef, useState } from 'react';
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  ChevronDown,
  Clock,
  Disc,
  Droplets,
  FileCheck2,
  Fuel,
  Gauge,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Tag,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  TaxiExpense,
  TaxiExpenseCategory,
  TaxiExpensePaymentSource,
  TaxiSettings,
} from '../types.js';
import {
  createTaxiExpense,
  deleteTaxiExpense,
  UnauthorizedError,
  updateTaxiExpense,
  updateTaxiSettings,
} from '../api.js';
import { formatPhp } from './TaxiCashbondPanel.js';
import { TaxiReceiptLightbox } from './TaxiReceiptLightbox.js';
import {
  computeOilChangeForecast,
  formatOilChangeEta,
  type OilChangeForecast,
} from '../utils/taxiOilChangeForecast.js';

const EXPENSE_CATEGORIES: TaxiExpenseCategory[] = [
  'Maintenance',
  'Oil & Fluids',
  'Tires & Brakes',
  'Registration / LTO',
  'Fuel',
  'Other',
];

export function ExpenseCategoryIcon({
  category,
  className = 'w-3.5 h-3.5 shrink-0',
}: {
  category: TaxiExpenseCategory;
  className?: string;
}) {
  switch (category) {
    case 'Maintenance':
      return <Wrench className={`${className} text-rose-400`} aria-hidden="true" />;
    case 'Oil & Fluids':
      return <Droplets className={`${className} text-amber-400`} aria-hidden="true" />;
    case 'Tires & Brakes':
      return <Disc className={`${className} text-sky-400`} aria-hidden="true" />;
    case 'Registration / LTO':
      return <FileCheck2 className={`${className} text-violet-400`} aria-hidden="true" />;
    case 'Fuel':
      return <Fuel className={`${className} text-emerald-400`} aria-hidden="true" />;
    default:
      return <Tag className={`${className} text-zinc-400`} aria-hidden="true" />;
  }
}

interface CategoryDropdownProps {
  value: TaxiExpenseCategory;
  onChange: (nextCategory: TaxiExpenseCategory) => void;
  ariaLabel?: string;
}

export const CategoryDropdown: React.FC<CategoryDropdownProps> = ({
  value,
  onChange,
  ariaLabel = 'Expense category',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (mouseEvent: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(mouseEvent.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape, true);
    };
  }, [isOpen]);

  const handleTriggerKeyDown = (keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowUp') {
      keyEvent.preventDefault();
      const step = keyEvent.key === 'ArrowDown' ? 1 : -1;
      if (!isOpen) {
        const selectedIdx = EXPENSE_CATEGORIES.indexOf(value);
        setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
        setIsOpen(true);
        return;
      }
      setHighlightedIndex((prevIdx) => {
        const count = EXPENSE_CATEGORIES.length;
        const baseIdx = prevIdx < 0 ? 0 : prevIdx;
        return (baseIdx + step + count) % count;
      });
    } else if (keyEvent.key === 'Enter' && isOpen) {
      keyEvent.preventDefault();
      const chosenIdx = highlightedIndex >= 0 ? highlightedIndex : 0;
      const chosenCategory = EXPENSE_CATEGORIES[chosenIdx];
      if (chosenCategory) {
        onChange(chosenCategory);
      }
      setIsOpen(false);
    } else if (keyEvent.key === 'Escape' && isOpen) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div ref={menuRef} className="relative min-w-0 w-full">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (nextOpen) {
            const selectedIdx = EXPENSE_CATEGORIES.indexOf(value);
            setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#111113] border text-xs text-zinc-100 hover:bg-zinc-900 transition-colors ${
          isOpen ? 'border-rose-500' : 'border-zinc-800'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <ExpenseCategoryIcon category={value} />
          <span className="truncate">{value}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-zinc-400 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 mt-1 rounded-lg border border-zinc-800 bg-[#111113] shadow-2xl p-1 z-40 space-y-0.5"
        >
          {EXPENSE_CATEGORIES.map((categoryOption, optionIndex) => {
            const isSelected = value === categoryOption;
            const isHighlighted = highlightedIndex === optionIndex;
            return (
              <button
                key={categoryOption}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(optionIndex)}
                onClick={() => {
                  onChange(categoryOption);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-2 py-1.5 rounded-md text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-zinc-800 text-zinc-50'
                    : isHighlighted
                    ? 'bg-zinc-900 text-zinc-100'
                    : 'text-zinc-300 hover:bg-zinc-900'
                } ${isHighlighted ? 'ring-1 ring-inset ring-rose-500/70' : ''}`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <ExpenseCategoryIcon category={categoryOption} />
                  <span className="truncate">{categoryOption}</span>
                </span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface TaxiExpensesPanelProps {
  expenses: TaxiExpense[];
  displayMonth: Date;
  latestOdometer?: { date: string; reading: number; deltaKm: number | null } | null;
  settings: TaxiSettings;
  oilChangeForecast?: OilChangeForecast | null;
  onJumpToDate?: (dateIso: string) => void;
  onStateChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiExpensesPanel: React.FC<TaxiExpensesPanelProps> = ({
  expenses,
  displayMonth,
  latestOdometer = null,
  settings,
  oilChangeForecast = null,
  onJumpToDate,
  onStateChanged,
  onUnauthorized,
}) => {
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [sourceFilter, setSourceFilter] = useState<'all' | TaxiExpensePaymentSource>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TaxiExpenseCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'date-desc' | 'amount-desc'>('date-desc');
  const [isAdding, setIsAdding] = useState(false);
  const [isEditingService, setIsEditingService] = useState(false);
  const [lastPmsInput, setLastPmsInput] = useState(
    settings.lastPmsOdometer !== null ? String(settings.lastPmsOdometer) : ''
  );
  const [pmsIntervalInput, setPmsIntervalInput] = useState(String(settings.pmsIntervalKm || 5000));
  const [ltoExpiryInput, setLtoExpiryInput] = useState(settings.ltoExpiry ?? '');
  const [franchiseExpiryInput, setFranchiseExpiryInput] = useState(settings.franchiseExpiry ?? '');
  const [insuranceExpiryInput, setInsuranceExpiryInput] = useState(settings.insuranceExpiry ?? '');
  const [isSavingService, setIsSavingService] = useState(false);
  const [serviceErrorMsg, setServiceErrorMsg] = useState<string | null>(null);

  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [category, setCategory] = useState<TaxiExpenseCategory>('Maintenance');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [paymentSource, setPaymentSource] = useState<TaxiExpensePaymentSource>('owner');
  const [syncPmsOnOilChange, setSyncPmsOnOilChange] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editCategory, setEditCategory] = useState<TaxiExpenseCategory>('Maintenance');
  const [editAmountInput, setEditAmountInput] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPaymentSource, setEditPaymentSource] = useState<TaxiExpensePaymentSource>('owner');
  const [isUpdatingExpense, setIsUpdatingExpense] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [reviewAmounts, setReviewAmounts] = useState<Record<string, string>>({});
  const [reviewSources, setReviewSources] = useState<Record<string, TaxiExpensePaymentSource>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewSyncPms, setReviewSyncPms] = useState<Record<string, boolean>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);

  useEffect(() => {
    if (isEditingService) return;
    setLastPmsInput(settings.lastPmsOdometer !== null ? String(settings.lastPmsOdometer) : '');
    setPmsIntervalInput(String(settings.pmsIntervalKm || 5000));
    setLtoExpiryInput(settings.ltoExpiry ?? '');
    setFranchiseExpiryInput(settings.franchiseExpiry ?? '');
    setInsuranceExpiryInput(settings.insuranceExpiry ?? '');
  }, [settings, isEditingService]);

  const pendingExpenses = expenses.filter((item) => item.status === 'pending');
  const approvedExpenses = expenses.filter(
    (item) => item.status !== 'pending' && item.status !== 'rejected'
  );

  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMM');

  const scopedExpenses =
    scope === 'month'
      ? approvedExpenses.filter((item) => item.date.startsWith(monthPrefix))
      : approvedExpenses;

  const categoryTotals = new Map<TaxiExpenseCategory, { total: number; count: number }>();
  for (const expenseItem of scopedExpenses) {
    const existing = categoryTotals.get(expenseItem.category) ?? { total: 0, count: 0 };
    existing.total = Math.round((existing.total + Math.max(0, expenseItem.amount || 0)) * 100) / 100;
    existing.count += 1;
    categoryTotals.set(expenseItem.category, existing);
  }

  const activeCategoryEntries = EXPENSE_CATEGORIES.filter((cat) => categoryTotals.has(cat));

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredExpenses = scopedExpenses.filter((item) => {
    if (sourceFilter !== 'all' && (item.paymentSource ?? 'owner') !== sourceFilter) return false;
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (!normalizedQuery) return true;
    return (
      item.description.toLowerCase().includes(normalizedQuery) ||
      item.category.toLowerCase().includes(normalizedQuery) ||
      item.date.includes(normalizedQuery)
    );
  });

  const visibleExpenses = [...filteredExpenses].sort((a, b) => {
    if (sortBy === 'amount-desc' && b.amount !== a.amount) {
      return b.amount - a.amount;
    }
    return b.date.localeCompare(a.date);
  });

  const visibleTotal = visibleExpenses.reduce(
    (sum, item) => sum + Math.max(0, item.amount || 0),
    0
  );

  const effectiveForecast =
    oilChangeForecast ??
    computeOilChangeForecast({
      readings: latestOdometer
        ? [{ date: latestOdometer.date, reading: latestOdometer.reading }]
        : [],
      latestOdometer,
      lastPmsOdometer: settings.lastPmsOdometer,
      pmsIntervalKm: settings.pmsIntervalKm,
    });

  const pmsStatus = (() => {
    if (!effectiveForecast) {
      return null;
    }
    const { nextDueKm, remainingKm, tone, estimatedDateIso } = effectiveForecast;
    const estSuffix =
      estimatedDateIso && remainingKm > 0
        ? ` · Est. ${format(parseISO(estimatedDateIso), 'MMM d')}`
        : '';
    if (remainingKm <= 0) {
      return {
        tone: 'overdue' as const,
        label: `PMS overdue by ${Math.abs(remainingKm).toLocaleString('en-PH')} km`,
      };
    }
    if (tone === 'soon') {
      return {
        tone: 'soon' as const,
        label: `PMS due in ${remainingKm.toLocaleString('en-PH')} km${estSuffix}`,
      };
    }
    return {
      tone: 'ok' as const,
      label: `Next PMS: ${nextDueKm.toLocaleString('en-PH')} km (${remainingKm.toLocaleString('en-PH')} km left)${estSuffix}`,
    };
  })();

  const todayStart = startOfDay(new Date());
  const renewalCandidates: Array<{ key: string; label: string; date: string | null }> = [
    { key: 'lto', label: 'LTO', date: settings.ltoExpiry },
    { key: 'franchise', label: 'Franchise', date: settings.franchiseExpiry },
    { key: 'insurance', label: 'Insurance', date: settings.insuranceExpiry },
  ];
  const renewalAlerts = renewalCandidates
    .filter((item): item is { key: string; label: string; date: string } => Boolean(item.date))
    .map((item) => ({
      ...item,
      daysLeft: differenceInCalendarDays(parseISO(item.date), todayStart),
    }))
    .filter((item) => item.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const handleSaveServiceSettings = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setServiceErrorMsg(null);

    const parsedInterval = Number(pmsIntervalInput);
    if (!Number.isFinite(parsedInterval) || parsedInterval < 100 || parsedInterval > 100000) {
      setServiceErrorMsg('Service interval must be between 100 and 100,000 km.');
      return;
    }

    const trimmedLastPms = lastPmsInput.trim();
    let parsedLastPms: number | null = null;
    if (trimmedLastPms !== '') {
      const num = Number(trimmedLastPms);
      if (!Number.isFinite(num) || num < 0 || num > 9999999) {
        setServiceErrorMsg('Last PMS odometer must be 0 or greater.');
        return;
      }
      parsedLastPms = Math.round(num);
    }

    try {
      setIsSavingService(true);
      await updateTaxiSettings({
        pmsIntervalKm: Math.round(parsedInterval),
        lastPmsOdometer: parsedLastPms,
        ltoExpiry: ltoExpiryInput.trim() || null,
        franchiseExpiry: franchiseExpiryInput.trim() || null,
        insuranceExpiry: insuranceExpiryInput.trim() || null,
      });
      await onStateChanged();
      setIsEditingService(false);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setServiceErrorMsg(
        err instanceof Error ? err.message : 'Failed to save service and renewal settings.'
      );
    } finally {
      setIsSavingService(false);
    }
  };

  const handleSaveExpense = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setErrorMsg(null);

    const parsedAmount = Number(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Enter an expense amount greater than 0.');
      return;
    }
    if (!date) {
      setErrorMsg('Select an expense date.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Enter an expense description.');
      return;
    }

    try {
      setIsSaving(true);
      await createTaxiExpense({
        date,
        category,
        amount: parsedAmount,
        description: description.trim(),
        paymentSource,
      });
      if (category === 'Oil & Fluids' && syncPmsOnOilChange && latestOdometer) {
        await updateTaxiSettings({ lastPmsOdometer: latestOdometer.reading });
      }
      await onStateChanged();
      setAmountInput('');
      setDescription('');
      setPaymentSource('owner');
      setSyncPmsOnOilChange(true);
      setIsAdding(false);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setIsSaving(false);
    }
  };

  const startEditingExpense = (expenseItem: TaxiExpense) => {
    setErrorMsg(null);
    setConfirmDeleteId(null);
    setEditingExpenseId(expenseItem.id);
    setEditDate(expenseItem.date);
    setEditCategory(expenseItem.category);
    setEditAmountInput(String(expenseItem.amount));
    setEditDescription(expenseItem.description);
    setEditPaymentSource(expenseItem.paymentSource === 'petty_cash' ? 'petty_cash' : 'owner');
  };

  const handleSaveEditedExpense = async (formEvent: React.FormEvent, expenseId: string) => {
    formEvent.preventDefault();
    setErrorMsg(null);

    const parsedAmount = Number(editAmountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setErrorMsg('Enter an expense amount of 0 or greater.');
      return;
    }
    if (!editDate) {
      setErrorMsg('Select an expense date.');
      return;
    }
    if (!editDescription.trim()) {
      setErrorMsg('Enter an expense description.');
      return;
    }

    try {
      setIsUpdatingExpense(true);
      await updateTaxiExpense(expenseId, {
        date: editDate,
        category: editCategory,
        amount: parsedAmount,
        description: editDescription.trim(),
        paymentSource: editPaymentSource,
      });
      await onStateChanged();
      setEditingExpenseId(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update expense.');
    } finally {
      setIsUpdatingExpense(false);
    }
  };

  const handleDelete = async (expenseId: string) => {
    setErrorMsg(null);
    try {
      setDeletingId(expenseId);
      await deleteTaxiExpense(expenseId);
      await onStateChanged();
      setConfirmDeleteId(null);
      if (editingExpenseId === expenseId) {
        setEditingExpenseId(null);
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleApprovePending = async (pendingItem: TaxiExpense) => {
    setErrorMsg(null);
    const rawAmount = reviewAmounts[pendingItem.id] ?? String(pendingItem.amount);
    const parsedAmount = rawAmount.trim() === '' ? 0 : Number(rawAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setErrorMsg('Enter an approved amount of 0 or greater.');
      return;
    }

    const shouldSyncPms =
      pendingItem.category === 'Oil & Fluids' &&
      Boolean(latestOdometer) &&
      Boolean(reviewSyncPms[pendingItem.id]);

    const noteVal = (reviewNotes[pendingItem.id] ?? '').trim();
    const chosenSource: TaxiExpensePaymentSource = reviewSources[pendingItem.id] ?? 'owner';

    try {
      setReviewingId(pendingItem.id);
      await updateTaxiExpense(pendingItem.id, {
        status: 'approved',
        amount: parsedAmount,
        paymentSource: chosenSource,
        reviewNote: noteVal,
      });
      if (shouldSyncPms && latestOdometer) {
        await updateTaxiSettings({ lastPmsOdometer: latestOdometer.reading });
      }
      await onStateChanged();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to approve submission.');
    } finally {
      setReviewingId(null);
    }
  };

  const handleRejectPending = async (expenseId: string) => {
    setErrorMsg(null);
    const noteVal = (reviewNotes[expenseId] ?? '').trim();
    try {
      setReviewingId(expenseId);
      await updateTaxiExpense(expenseId, {
        status: 'rejected',
        reviewNote: noteVal,
      });
      await onStateChanged();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reject submission.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Wrench className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-semibold text-zinc-100 mr-0.5">
                Maintenance &amp; Expenses
              </h3>
              {pendingExpenses.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-[11px] font-semibold text-amber-300 tabular-nums">
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Pending Review ({pendingExpenses.length})</span>
                </span>
              )}
              {latestOdometer && (
                <span
                  title={`Latest Wednesday coding-day odometer reading (${latestOdometer.date})`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/30 text-[11px] font-medium text-sky-300 tabular-nums"
                >
                  <Gauge className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{latestOdometer.reading.toLocaleString('en-PH')} km</span>
                  {latestOdometer.deltaKm !== null && (
                    <span className="text-sky-200/90">
                      (+{latestOdometer.deltaKm.toLocaleString('en-PH')} km)
                    </span>
                  )}
                  <span className="text-sky-400/70 font-normal">
                    {format(parseISO(latestOdometer.date), 'MMM d')}
                  </span>
                </span>
              )}
              {pmsStatus && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                    pmsStatus.tone === 'overdue'
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                      : pmsStatus.tone === 'soon'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  }`}
                >
                  {pmsStatus.tone !== 'ok' && (
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{pmsStatus.label}</span>
                </span>
              )}
              {renewalAlerts.map((alertItem) => (
                <span
                  key={alertItem.key}
                  title={`${alertItem.label} expiry date: ${alertItem.date}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                    alertItem.daysLeft < 0
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {alertItem.daysLeft < 0
                      ? `${alertItem.label} expired ${Math.abs(alertItem.daysLeft)}d ago`
                      : alertItem.daysLeft === 0
                      ? `${alertItem.label} expires today`
                      : `${alertItem.label} due in ${alertItem.daysLeft}d`}
                  </span>
                </span>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500 tabular-nums">
              {scope === 'month' ? `${monthLabel} total:` : 'All-time total:'}{' '}
              <span className="text-rose-300 font-medium">{formatPhp(visibleTotal)}</span>
              {' · '}
              {visibleExpenses.length} {visibleExpenses.length === 1 ? 'item' : 'items'}
              {categoryFilter !== 'all' && ` (${categoryFilter})`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setServiceErrorMsg(null);
              setIsEditingService((prev) => !prev);
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
              isEditingService
                ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Service &amp; Renewals</span>
          </button>

          <div className="flex items-center p-0.5 rounded-lg bg-zinc-950 border border-zinc-800">
            {(
              [
                ['all', 'All'],
                ['petty_cash', 'Petty Cash'],
                ['owner', 'Owner'],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                  sourceFilter === val
                    ? val === 'petty_cash'
                      ? 'bg-teal-500/20 text-teal-300'
                      : 'bg-zinc-800 text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex items-center p-0.5 rounded-lg bg-zinc-950 border border-zinc-800">
            <button
              type="button"
              onClick={() => setScope('month')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                scope === 'month'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {monthLabel}
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                scope === 'all'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setIsAdding((prev) => !prev);
            }}
            className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors inline-flex items-center gap-1"
          >
            {isAdding ? (
              <>
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Expense</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Next Oil Change Forecast Card */}
      {effectiveForecast && (
        <div
          className={`p-3 rounded-lg border space-y-2 ${
            effectiveForecast.tone === 'overdue'
              ? 'bg-rose-500/[0.06] border-rose-500/35'
              : effectiveForecast.tone === 'soon'
              ? 'bg-amber-500/[0.06] border-amber-500/35'
              : 'bg-zinc-950/80 border-zinc-800/80'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Droplets
                className={`w-3.5 h-3.5 shrink-0 ${
                  effectiveForecast.tone === 'overdue'
                    ? 'text-rose-400'
                    : effectiveForecast.tone === 'soon'
                    ? 'text-amber-400'
                    : 'text-sky-400'
                }`}
                aria-hidden="true"
              />
              <span>Next Oil Change</span>
              <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
                at {effectiveForecast.nextDueKm.toLocaleString('en-PH')} km
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-xs font-semibold tabular-nums ${
                  effectiveForecast.tone === 'overdue'
                    ? 'text-rose-300'
                    : effectiveForecast.tone === 'soon'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                {formatOilChangeEta(effectiveForecast)}
              </span>
              {onJumpToDate && effectiveForecast.estimatedDateIso && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToDate(
                      effectiveForecast.remainingKm <= 0
                        ? format(new Date(), 'yyyy-MM-dd')
                        : effectiveForecast.estimatedDateIso!
                    )
                  }
                  className="px-2 py-0.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-medium text-zinc-200 transition-colors"
                >
                  View on Calendar
                </button>
              )}
            </div>
          </div>

          <div className="h-1.5 w-full rounded-full bg-zinc-900 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                effectiveForecast.tone === 'overdue'
                  ? 'bg-rose-500'
                  : effectiveForecast.tone === 'soon'
                  ? 'bg-amber-400'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${effectiveForecast.progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-zinc-400 tabular-nums">
            <span>
              Last oil change: {effectiveForecast.lastPmsOdometer.toLocaleString('en-PH')} km
              {' · '}
              {effectiveForecast.kmSinceLastPms.toLocaleString('en-PH')} /{' '}
              {effectiveForecast.pmsIntervalKm.toLocaleString('en-PH')} km (
              {effectiveForecast.progressPct}%)
            </span>
            <span>
              {effectiveForecast.avgKmPerWeek !== null && effectiveForecast.avgKmPerDay !== null
                ? `Pace: ~${effectiveForecast.avgKmPerWeek.toLocaleString('en-PH')} km/wk (~${effectiveForecast.avgKmPerDay} km/day)`
                : 'Log 2+ Wed odometer readings to estimate date'}
            </span>
          </div>
        </div>
      )}

      {/* PMS & Renewal Dates Settings Drawer */}
      {isEditingService && (
        <form
          onSubmit={handleSaveServiceSettings}
          className="p-3 rounded-lg bg-zinc-950 border border-sky-500/30 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-sky-300">
              Oil Change / PMS &amp; Renewal Reminders
            </span>
            <button
              type="button"
              onClick={() => setIsEditingService(false)}
              className="text-zinc-400 hover:text-zinc-200 p-1"
              aria-label="Close service settings"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {serviceErrorMsg && (
            <p role="alert" className="text-xs text-rose-400">
              {serviceErrorMsg}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label htmlFor="taxi-pms-last" className="text-[11px] font-medium text-zinc-400">
                  Last Oil Change / PMS (km)
                </label>
                {latestOdometer && (
                  <button
                    type="button"
                    onClick={() => setLastPmsInput(String(latestOdometer.reading))}
                    className="text-[10px] font-medium text-sky-300 hover:text-sky-200"
                  >
                    Use latest ({latestOdometer.reading.toLocaleString('en-PH')})
                  </button>
                )}
              </div>
              <input
                id="taxi-pms-last"
                type="number"
                min="0"
                max="9999999"
                step="1"
                placeholder="e.g., 120000"
                value={lastPmsInput}
                onChange={(event) => setLastPmsInput(event.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-sky-500 tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="taxi-pms-interval" className="block text-[11px] font-medium text-zinc-400 mb-1">
                PMS Interval (km)
              </label>
              <input
                id="taxi-pms-interval"
                type="number"
                min="100"
                max="100000"
                step="100"
                required
                value={pmsIntervalInput}
                onChange={(event) => setPmsIntervalInput(event.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-sky-500 tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="taxi-lto-expiry" className="block text-[11px] font-medium text-zinc-400 mb-1">
                LTO Registration Expiry
              </label>
              <input
                id="taxi-lto-expiry"
                type="date"
                value={ltoExpiryInput}
                onChange={(event) => setLtoExpiryInput(event.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label htmlFor="taxi-franchise-expiry" className="block text-[11px] font-medium text-zinc-400 mb-1">
                LTFRB Franchise Expiry
              </label>
              <input
                id="taxi-franchise-expiry"
                type="date"
                value={franchiseExpiryInput}
                onChange={(event) => setFranchiseExpiryInput(event.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label htmlFor="taxi-insurance-expiry" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Insurance Expiry
              </label>
              <input
                id="taxi-insurance-expiry"
                type="date"
                value={insuranceExpiryInput}
                onChange={(event) => setInsuranceExpiryInput(event.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isSavingService}
              onClick={() => setIsEditingService(false)}
              className="px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSavingService}
              className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium disabled:opacity-50"
            >
              {isSavingService ? 'Saving...' : 'Save Reminders'}
            </button>
          </div>
        </form>
      )}

      {/* Pending Staff Submissions Review Queue */}
      {pendingExpenses.length > 0 && (
        <div className="p-3 rounded-lg bg-amber-500/[0.06] border border-amber-500/35 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Pending Review ({pendingExpenses.length})</span>
            </div>
            <span className="text-[11px] text-amber-200/70">
              Excluded from Net Profit &amp; CSV until approved
            </span>
          </div>

          <div className="space-y-2">
            {pendingExpenses.map((pendingItem) => {
              const amountVal = reviewAmounts[pendingItem.id] ?? String(pendingItem.amount);
              const isBusy = reviewingId === pendingItem.id;
              const isOilChange = pendingItem.category === 'Oil & Fluids' && Boolean(latestOdometer);
              return (
                <div
                  key={pendingItem.id}
                  className="p-2.5 rounded-lg bg-[#111113] border border-zinc-800 space-y-2"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-zinc-300">
                          <ExpenseCategoryIcon category={pendingItem.category} className="w-3 h-3 shrink-0" />
                          <span>{pendingItem.category}</span>
                        </span>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {pendingItem.date}
                        </span>
                        {(pendingItem.submittedByLabel || pendingItem.submittedBy) && (
                          <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400">
                            by {pendingItem.submittedByLabel || pendingItem.submittedBy}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-100 break-words">
                        {pendingItem.description}
                      </div>
                      {pendingItem.receiptImage && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              src: pendingItem.receiptImage!,
                              title: `${pendingItem.date} — ${pendingItem.description}`,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-sky-300 hover:text-sky-200 transition-colors"
                        >
                          <img
                            src={pendingItem.receiptImage}
                            alt="Submitted receipt"
                            className="w-5 h-5 rounded object-cover border border-zinc-700"
                          />
                          <span>View Receipt Photo</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 shrink-0">
                      <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-950 border border-zinc-800">
                        <button
                          type="button"
                          onClick={() =>
                            setReviewSources((prev) => ({
                              ...prev,
                              [pendingItem.id]: 'owner',
                            }))
                          }
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                            (reviewSources[pendingItem.id] ?? 'owner') === 'owner'
                              ? 'bg-zinc-800 text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          Owner
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setReviewSources((prev) => ({
                              ...prev,
                              [pendingItem.id]: 'petty_cash',
                            }))
                          }
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 ${
                            reviewSources[pendingItem.id] === 'petty_cash'
                              ? 'bg-teal-500/20 text-teal-300'
                              : 'text-zinc-400 hover:text-teal-300'
                          }`}
                        >
                          <Wallet className="w-3 h-3" aria-hidden="true" />
                          <span>Petty Cash</span>
                        </button>
                      </div>
                      <div className="relative w-28">
                        <span
                          className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 pointer-events-none"
                          aria-hidden="true"
                        >
                          ₱
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          aria-label={`Approved amount for ${pendingItem.description}`}
                          value={amountVal}
                          onChange={(event) =>
                            setReviewAmounts((prev) => ({
                              ...prev,
                              [pendingItem.id]: event.target.value,
                            }))
                          }
                          className="w-full pl-5 pr-2 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 tabular-nums"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprovePending(pendingItem)}
                        className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isBusy ? '...' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectPending(pendingItem.id)}
                        className="px-2.5 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    maxLength={200}
                    aria-label={`Admin note for ${pendingItem.description}`}
                    placeholder="Admin note (optional, visible to staff)"
                    value={reviewNotes[pendingItem.id] ?? ''}
                    onChange={(event) =>
                      setReviewNotes((prev) => ({
                        ...prev,
                        [pendingItem.id]: event.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />

                  {isOilChange && latestOdometer && (
                    <label className="flex items-center gap-2 pt-0.5 text-[11px] text-sky-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(reviewSyncPms[pendingItem.id])}
                        onChange={(event) =>
                          setReviewSyncPms((prev) => ({
                            ...prev,
                            [pendingItem.id]: event.target.checked,
                          }))
                        }
                        className="accent-sky-500 rounded"
                      />
                      <span>
                        Also update Last Oil Change / PMS to{' '}
                        <span className="font-semibold tabular-nums">
                          {latestOdometer.reading.toLocaleString('en-PH')} km
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Category Breakdown, Search & Sort Toolbar */}
      {(approvedExpenses.length > 0 || searchQuery.length > 0) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                  : 'bg-zinc-950/70 border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All ({scopedExpenses.length})
            </button>
            {activeCategoryEntries.map((cat) => {
              const stats = categoryTotals.get(cat);
              if (!stats) return null;
              const isSelected = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(isSelected ? 'all' : cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors inline-flex items-center gap-1.5 tabular-nums ${
                    isSelected
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : 'bg-zinc-950/70 border-zinc-800/80 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <ExpenseCategoryIcon category={cat} className="w-3 h-3 shrink-0" />
                  <span>{cat}</span>
                  <span className="text-rose-300/90">{formatPhp(stats.total)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="relative flex-1 sm:w-48">
              <Search
                className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Search expenses"
                placeholder="Search oil, brake, tire..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="w-full pl-7 pr-6 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear expense search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                setSortBy((prev) => (prev === 'date-desc' ? 'amount-desc' : 'date-desc'))
              }
              title={sortBy === 'date-desc' ? 'Sorted by newest first' : 'Sorted by highest amount first'}
              className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-[11px] font-medium text-zinc-300 hover:text-zinc-100 transition-colors inline-flex items-center gap-1 shrink-0"
            >
              <ArrowUpDown className="w-3 h-3 text-zinc-400" aria-hidden="true" />
              <span>{sortBy === 'date-desc' ? 'Newest' : 'Highest ₱'}</span>
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-400">
          {errorMsg}
        </p>
      )}

      {isAdding && (
        <form
          onSubmit={handleSaveExpense}
          className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="date"
              required
              aria-label="Expense date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
            />
            <CategoryDropdown
              value={category}
              onChange={setCategory}
              ariaLabel="Expense category"
            />
            <input
              type="number"
              min="0.01"
              step="any"
              required
              aria-label="Expense amount in pesos"
              placeholder="Amount (₱)"
              value={amountInput}
              onChange={(event) => setAmountInput(event.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500 tabular-nums"
            />
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              required
              maxLength={200}
              aria-label="Expense description"
              placeholder="e.g., Wednesday coding oil change & filter"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="min-w-0 flex-1 px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] text-zinc-400">Paid from:</span>
              <div className="inline-flex items-center p-0.5 rounded-md bg-[#111113] border border-zinc-800">
                <button
                  type="button"
                  onClick={() => setPaymentSource('owner')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                    paymentSource === 'owner'
                      ? 'bg-zinc-800 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Owner
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentSource('petty_cash')}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 ${
                    paymentSource === 'petty_cash'
                      ? 'bg-teal-500/20 text-teal-300'
                      : 'text-zinc-400 hover:text-teal-300'
                  }`}
                >
                  <Wallet className="w-3 h-3" aria-hidden="true" />
                  <span>Petty Cash</span>
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium disabled:opacity-50 shrink-0"
            >
              {isSaving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
          {category === 'Oil & Fluids' && latestOdometer && (
            <label className="flex items-center gap-2 pt-0.5 text-[11px] text-sky-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncPmsOnOilChange}
                onChange={(event) => setSyncPmsOnOilChange(event.target.checked)}
                className="accent-sky-500 rounded"
              />
              <span>
                Also update Last Oil Change / PMS to{' '}
                <span className="font-semibold tabular-nums">
                  {latestOdometer.reading.toLocaleString('en-PH')} km
                </span>
              </span>
            </label>
          )}
        </form>
      )}

      {visibleExpenses.length === 0 ? (
        <div className="text-xs text-zinc-500 py-1 flex flex-wrap items-center gap-2">
          <span>
            {normalizedQuery
              ? `No expenses matching "${searchQuery.trim()}"${scope === 'month' ? ` in ${monthLabel}` : ''}.`
              : categoryFilter !== 'all'
              ? `No ${categoryFilter} expenses logged${scope === 'month' ? ` in ${monthLabel}` : ''}.`
              : scope === 'month'
              ? `No maintenance or expenses logged in ${monthLabel}.`
              : 'No maintenance or expenses logged yet.'}
          </span>
          {normalizedQuery && scope === 'month' && (
            <button
              type="button"
              onClick={() => setScope('all')}
              className="text-sky-300 hover:text-sky-200 underline font-medium"
            >
              Search all time
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-zinc-800/60 max-h-64 overflow-y-auto">
          {visibleExpenses.map((expense) => {
            const isConfirming = confirmDeleteId === expense.id;
            const isEditingRow = editingExpenseId === expense.id;

            if (isEditingRow) {
              return (
                <form
                  key={expense.id}
                  onSubmit={(formEvent) => handleSaveEditedExpense(formEvent, expense.id)}
                  className="py-2.5 space-y-2"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="date"
                      required
                      aria-label="Edit expense date"
                      value={editDate}
                      onChange={(event) => setEditDate(event.target.value)}
                      className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                    />
                    <CategoryDropdown
                      value={editCategory}
                      onChange={setEditCategory}
                      ariaLabel="Edit expense category"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      aria-label="Edit expense amount"
                      value={editAmountInput}
                      onChange={(event) => setEditAmountInput(event.target.value)}
                      className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500 tabular-nums"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      required
                      maxLength={200}
                      aria-label="Edit expense description"
                      value={editDescription}
                      onChange={(event) => setEditDescription(event.target.value)}
                      className="min-w-0 flex-1 px-2.5 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                    />
                    <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-950 border border-zinc-800 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditPaymentSource('owner')}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                          editPaymentSource === 'owner'
                            ? 'bg-zinc-800 text-zinc-100'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Owner
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditPaymentSource('petty_cash')}
                        className={`px-2 py-1 rounded text-[11px] font-medium transition-colors inline-flex items-center gap-1 ${
                          editPaymentSource === 'petty_cash'
                            ? 'bg-teal-500/20 text-teal-300'
                            : 'text-zinc-400 hover:text-teal-300'
                        }`}
                      >
                        <Wallet className="w-3 h-3" aria-hidden="true" />
                        <span>Petty Cash</span>
                      </button>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isUpdatingExpense}
                        onClick={() => setEditingExpenseId(null)}
                        className="px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isUpdatingExpense}
                        className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
                      >
                        {isUpdatingExpense ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={expense.id}
                className="py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <span className="w-fit inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-zinc-300 shrink-0">
                      <ExpenseCategoryIcon category={expense.category} className="w-3 h-3 shrink-0" />
                      <span>{expense.category}</span>
                    </span>
                    {expense.paymentSource === 'petty_cash' && (
                      <span className="w-fit inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-500/15 border border-teal-500/30 text-[10px] font-medium text-teal-300 shrink-0">
                        <Wallet className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Petty Cash</span>
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-zinc-200 truncate">{expense.description}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                      <span className="font-mono">{expense.date}</span>
                      {(expense.submittedByLabel || expense.submittedBy) && (
                        <span>· by {expense.submittedByLabel || expense.submittedBy}</span>
                      )}
                      {expense.receiptImage && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              src: expense.receiptImage!,
                              title: `${expense.date} — ${expense.description}`,
                            })
                          }
                          className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium"
                        >
                          <ImageIcon className="w-3 h-3" aria-hidden="true" />
                          <span>Receipt</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-medium text-rose-400 tabular-nums mr-1">
                    {expense.amount > 0 ? `-${formatPhp(expense.amount)}` : '₱0'}
                  </span>
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={deletingId === expense.id}
                        onClick={() => handleDelete(expense.id)}
                        className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px]"
                      >
                        {deletingId === expense.id ? '...' : 'Del'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-200"
                        aria-label="Cancel delete expense"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditingExpense(expense)}
                        className="p-2 sm:p-1 text-zinc-500 hover:text-zinc-200 transition-colors"
                        aria-label={`Edit expense ${expense.description}`}
                        title="Edit expense"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(expense.id)}
                        className="p-2 sm:p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                        aria-label={`Delete expense ${expense.description}`}
                        title="Delete expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TaxiReceiptLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />
    </div>
  );
};
