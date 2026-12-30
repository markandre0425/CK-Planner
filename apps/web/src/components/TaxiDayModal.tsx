import React, { useEffect, useRef, useState } from 'react';
import { addDays, format, parseISO, subDays } from 'date-fns';
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Droplets,
  Gauge,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  TaxiChecklistItemStatus,
  TaxiDayEntry,
  TaxiDriver,
  TaxiExpense,
  TaxiExpenseCategory,
  TaxiWednesdayChecklist,
} from '../types.js';
import {
  addTaxiWednesdayNote,
  createTaxiExpense,
  deleteTaxiWednesdayNote,
  saveTaxiDay,
  saveTaxiWednesdayChecklist,
  saveTaxiWednesdayOdometer,
  UnauthorizedError,
  updateTaxiSettings,
} from '../api.js';
import { formatPhp, isWednesdayIso } from './TaxiCashbondPanel.js';
import { CategoryDropdown, ExpenseCategoryIcon } from './TaxiExpensesPanel.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';
import { formatOilChangeEta, type OilChangeForecast } from '../utils/taxiOilChangeForecast.js';

interface DriverSelectOption {
  value: string;
  label: string;
  dotClass?: string;
}

interface DriverSelectDropdownProps {
  id: string;
  ariaLabel: string;
  value: string;
  options: DriverSelectOption[];
  placeholder?: string;
  isInvalid?: boolean;
  describedBy?: string;
  onChange: (nextValue: string) => void;
  onBlur?: () => void;
}

const DriverSelectDropdown: React.FC<DriverSelectDropdownProps> = ({
  id,
  ariaLabel,
  value,
  options,
  placeholder = 'Select driver...',
  isInvalid = false,
  describedBy,
  onChange,
  onBlur,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (mouseEvent: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(mouseEvent.target as Node)) {
        setIsOpen(false);
        onBlur?.();
      }
    };
    const handleEscape = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === 'Escape') {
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
  }, [isOpen, onBlur]);

  const activeOption = options.find((opt) => opt.value === value) ?? null;

  const handleTriggerKeyDown = (keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowUp') {
      keyEvent.preventDefault();
      const step = keyEvent.key === 'ArrowDown' ? 1 : -1;
      if (!isOpen) {
        const selectedIdx = options.findIndex((opt) => opt.value === value);
        setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
        setIsOpen(true);
        return;
      }
      setHighlightedIndex((prevIdx) => {
        const count = options.length;
        if (count === 0) return -1;
        const baseIdx = prevIdx < 0 ? 0 : prevIdx;
        return (baseIdx + step + count) % count;
      });
    } else if (keyEvent.key === 'Enter' && isOpen) {
      keyEvent.preventDefault();
      const chosenIdx = highlightedIndex >= 0 ? highlightedIndex : 0;
      const chosenOption = options[chosenIdx];
      if (chosenOption) {
        onChange(chosenOption.value);
      }
      setIsOpen(false);
    } else if (keyEvent.key === 'Escape' && isOpen) {
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      setIsOpen(false);
    }
  };

  return (
    <div ref={menuRef} className="relative w-full">
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-invalid={isInvalid ? 'true' : 'false'}
        aria-describedby={describedBy}
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (nextOpen) {
            const selectedIdx = options.findIndex((opt) => opt.value === value);
            setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full px-3 py-2 rounded-lg bg-zinc-950 border text-sm text-left flex items-center justify-between gap-2 transition-colors focus:outline-none ${
          isInvalid
            ? 'border-rose-500 focus:border-rose-400'
            : isOpen
            ? 'border-emerald-500'
            : 'border-zinc-800 hover:border-zinc-700 focus:border-emerald-500'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {activeOption?.dotClass && (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${activeOption.dotClass}`}
              aria-hidden="true"
            />
          )}
          <span
            className={`truncate ${
              activeOption ? 'text-zinc-100' : 'text-zinc-400'
            }`}
          >
            {activeOption ? activeOption.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-zinc-400 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 mt-1.5 rounded-xl border border-zinc-800 bg-[#111113] shadow-2xl p-1.5 z-50 max-h-56 overflow-y-auto space-y-0.5"
        >
          {options.map((optionItem, optionIndex) => {
            const isSelected = optionItem.value === value;
            const isHighlighted = highlightedIndex === optionIndex;
            return (
              <button
                key={optionItem.value || '__empty__'}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlightedIndex(optionIndex)}
                onClick={() => {
                  onChange(optionItem.value);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-zinc-800 text-zinc-50'
                    : isHighlighted
                    ? 'bg-zinc-900 text-zinc-100'
                    : 'text-zinc-300 hover:bg-zinc-900'
                } ${isHighlighted ? 'ring-1 ring-inset ring-emerald-500/70' : ''}`}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  {optionItem.dotClass ? (
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${optionItem.dotClass}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full shrink-0 border border-zinc-600"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{optionItem.label}</span>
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

interface TaxiDayModalProps {
  isOpen: boolean;
  readOnly?: boolean;
  dateIso: string | null;
  existingEntry: TaxiDayEntry | null;
  drivers: TaxiDriver[];
  driverBalances: Map<string, number>;
  dayExpenses: TaxiExpense[];
  latestOdometer?: { date: string; reading: number; deltaKm: number | null } | null;
  oilChangeForecast?: OilChangeForecast | null;
  isProjectedOilChangeDate?: boolean;
  previousDriverId?: string | null;
  defaultBoundary: number;
  defaultCashbond: number;
  onNavigateDate?: (nextDateIso: string) => void;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiDayModal: React.FC<TaxiDayModalProps> = ({
  isOpen,
  readOnly = false,
  dateIso,
  existingEntry,
  drivers,
  driverBalances,
  dayExpenses,
  latestOdometer = null,
  oilChangeForecast = null,
  isProjectedOilChangeDate = false,
  previousDriverId = null,
  defaultBoundary,
  defaultCashbond,
  onNavigateDate,
  onClose,
  onSaved,
  onUnauthorized,
}) => {
  const initialActiveDriverId =
    existingEntry?.driverId &&
    drivers.some((driver) => driver.id === existingEntry.driverId)
      ? existingEntry.driverId
      : '';

  const [driverId, setDriverId] = useState(initialActiveDriverId);
  const [boundaryInput, setBoundaryInput] = useState(
    existingEntry && existingEntry.boundary > 0 ? String(existingEntry.boundary) : ''
  );
  const [expectedBoundaryInput, setExpectedBoundaryInput] = useState(
    existingEntry && existingEntry.expectedBoundary && existingEntry.expectedBoundary > 0
      ? String(existingEntry.expectedBoundary)
      : initialActiveDriverId
      ? String(defaultBoundary)
      : ''
  );
  const [shortSettled, setShortSettled] = useState(Boolean(existingEntry?.shortSettled));
  const [cashbondInput, setCashbondInput] = useState(
    initialActiveDriverId && existingEntry && existingEntry.cashbond > 0
      ? String(existingEntry.cashbond)
      : initialActiveDriverId
      ? '0'
      : ''
  );
  const [note, setNote] = useState(existingEntry?.note ?? '');
  const [wedNoteAuthorId, setWedNoteAuthorId] = useState<string>(() =>
    readOnly ? (drivers.length === 1 ? drivers[0].id : '') : '__admin__'
  );
  const [wedNoteText, setWedNoteText] = useState('');
  const [wedDriverTouched, setWedDriverTouched] = useState(false);
  const [wedTextTouched, setWedTextTouched] = useState(false);
  const [odometerInput, setOdometerInput] = useState<string>(
    existingEntry?.odometerReading !== undefined && existingEntry?.odometerReading !== null
      ? String(existingEntry.odometerReading)
      : ''
  );
  const [isSavingOdometer, setIsSavingOdometer] = useState(false);
  const [odometerSavedNotice, setOdometerSavedNotice] = useState(false);
  const [checklist, setChecklist] = useState<
    Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'>
  >(() => ({
    ...(existingEntry?.wednesdayChecklist?.oil ? { oil: existingEntry.wednesdayChecklist.oil } : {}),
    ...(existingEntry?.wednesdayChecklist?.coolant ? { coolant: existingEntry.wednesdayChecklist.coolant } : {}),
    ...(existingEntry?.wednesdayChecklist?.tires ? { tires: existingEntry.wednesdayChecklist.tires } : {}),
    ...(existingEntry?.wednesdayChecklist?.brakes ? { brakes: existingEntry.wednesdayChecklist.brakes } : {}),
    ...(existingEntry?.wednesdayChecklist?.lightsAc ? { lightsAc: existingEntry.wednesdayChecklist.lightsAc } : {}),
  }));
  const [isSavingChecklist, setIsSavingChecklist] = useState(false);
  const [checklistSavedNotice, setChecklistSavedNotice] = useState(false);
  const [isAddingExpense, setIsAddingExpense] = useState(false);
  const [expenseCategory, setExpenseCategory] = useState<TaxiExpenseCategory>('Maintenance');
  const [expenseAmountInput, setExpenseAmountInput] = useState('');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [syncPmsOnOilChange, setSyncPmsOnOilChange] = useState(true);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [expenseErrorMsg, setExpenseErrorMsg] = useState<string | null>(null);
  const [deletingWedNoteId, setDeletingWedNoteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dayFormRef = useRef<HTMLFormElement>(null);
  const inlineExpenseFormRef = useRef<HTMLFormElement>(null);

  const driverExistsInRoster =
    !existingEntry?.driverId ||
    drivers.some((driver) => driver.id === existingEntry.driverId);



  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (!isOpen || !dateIso || !dialogElement) return;
    if (!dialogElement.open) {
      dialogElement.showModal();
    }
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const isOutsideDialog = (event: PointerEvent) => {
      const bounds = dialogElement.getBoundingClientRect();
      return (
        event.clientX < bounds.left ||
        event.clientX > bounds.right ||
        event.clientY < bounds.top ||
        event.clientY > bounds.bottom
      );
    };

    let pressedOutside = false;
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialog(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (
        !isSaving &&
        !isSavingOdometer &&
        !isSavingExpense &&
        pressedOutside &&
        isOutsideDialog(event)
      ) {
        dialogElement.close();
      }
    };

    dialogElement.addEventListener('pointerdown', handlePointerDown);
    dialogElement.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialogElement.removeEventListener('pointerdown', handlePointerDown);
      dialogElement.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen, dateIso, isSaving, isSavingOdometer, isSavingExpense]);

  if (!isOpen || !dateIso) {
    return null;
  }

  const isWednesday = isWednesdayIso(dateIso);
  const formattedDate = format(parseISO(dateIso), 'EEEE, MMM d, yyyy');

  const selectedDriver = drivers.find((driverItem) => driverItem.id === driverId) ?? null;
  const previousDriver = previousDriverId
    ? drivers.find((driverItem) => driverItem.id === previousDriverId) ?? null
    : null;
  const selectedBalance = selectedDriver
    ? driverBalances.get(selectedDriver.id) ?? selectedDriver.initialCashbond
    : 0;
  const isSelectedDriverCapped = Boolean(
    selectedDriver?.cashbondCap &&
      selectedDriver.cashbondCap > 0 &&
      selectedBalance >= selectedDriver.cashbondCap
  );

  const boundaryNum = boundaryInput.trim() === '' ? 0 : Number(boundaryInput);
  const targetNum = expectedBoundaryInput.trim() === '' ? 0 : Number(expectedBoundaryInput);
  const liveShortAmount =
    driverId &&
    Number.isFinite(boundaryNum) &&
    Number.isFinite(targetNum) &&
    targetNum > 0 &&
    boundaryNum < targetNum
      ? Math.round((targetNum - boundaryNum) * 100) / 100
      : 0;

  const handleDriverChange = (nextId: string) => {
    setDriverId(nextId);
    if (!nextId) {
      setCashbondInput('');
      setExpectedBoundaryInput('');
      setShortSettled(false);
      if (!existingEntry && boundaryInput === String(defaultBoundary)) {
        setBoundaryInput('');
      }
      return;
    }

    const nextDriver = drivers.find((driverItem) => driverItem.id === nextId);
    const nextBalance = nextDriver
      ? driverBalances.get(nextDriver.id) ?? nextDriver.initialCashbond
      : 0;
    const nextCapped = Boolean(
      nextDriver?.cashbondCap &&
        nextDriver.cashbondCap > 0 &&
        nextBalance >= nextDriver.cashbondCap
    );

    if (!driverId) {
      setCashbondInput(nextCapped ? '0' : String(defaultCashbond));
      if (boundaryInput.trim() === '') {
        setBoundaryInput(String(defaultBoundary));
      }
      if (expectedBoundaryInput.trim() === '') {
        setExpectedBoundaryInput(String(defaultBoundary));
      }
    } else if (!existingEntry) {
      setCashbondInput(nextCapped ? '0' : String(defaultCashbond));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    try {
      setIsSaving(true);
      if (isWednesday) {
        await saveTaxiDay(dateIso, {
          driverId: null,
          boundary: 0,
          expectedBoundary: 0,
          shortSettled: false,
          cashbond: 0,
          note: note.trim(),
        });
      } else {
        const boundaryVal = boundaryInput.trim() === '' ? 0 : Number(boundaryInput);
        if (!Number.isFinite(boundaryVal) || boundaryVal < 0) {
          setErrorMsg('Boundary income must be 0 or greater.');
          setIsSaving(false);
          return;
        }
        const expectedVal =
          !driverId || expectedBoundaryInput.trim() === ''
            ? 0
            : Number(expectedBoundaryInput);
        if (!Number.isFinite(expectedVal) || expectedVal < 0) {
          setErrorMsg('Target boundary must be 0 or greater.');
          setIsSaving(false);
          return;
        }
        const cashbondVal =
          !driverId || cashbondInput.trim() === '' ? 0 : Number(cashbondInput);
        if (!Number.isFinite(cashbondVal) || cashbondVal < 0) {
          setErrorMsg('Cashbond must be 0 or greater.');
          setIsSaving(false);
          return;
        }
        await saveTaxiDay(dateIso, {
          driverId: driverId || null,
          boundary: boundaryVal,
          expectedBoundary: driverId ? expectedVal : 0,
          shortSettled: driverId ? shortSettled : false,
          cashbond: driverId ? cashbondVal : 0,
          note: note.trim(),
        });
      }

      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save day entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = async () => {
    setErrorMsg(null);
    try {
      setIsSaving(true);
      await saveTaxiDay(dateIso, {
        driverId: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: '',
      });
      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear day.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveOdometer = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setOdometerSavedNotice(false);

    const trimmedOdo = odometerInput.trim();
    let parsedReading: number | null;
    if (trimmedOdo === '') {
      parsedReading = null;
    } else {
      const numericReading = Number(trimmedOdo);
      if (!Number.isFinite(numericReading) || numericReading < 0 || numericReading > 9999999) {
        setErrorMsg('Enter a valid odometer reading in km (0 or greater).');
        return;
      }
      parsedReading = Math.round(numericReading);
    }

    try {
      setIsSavingOdometer(true);
      await saveTaxiWednesdayOdometer(dateIso, parsedReading);
      await onSaved();
      setOdometerSavedNotice(true);
      window.setTimeout(() => setOdometerSavedNotice(false), 2200);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save odometer reading.');
    } finally {
      setIsSavingOdometer(false);
    }
  };

  const CHECKLIST_ITEMS: Array<{
    key: 'oil' | 'coolant' | 'tires' | 'brakes' | 'lightsAc';
    label: string;
  }> = [
    { key: 'oil', label: 'Oil level' },
    { key: 'coolant', label: 'Coolant' },
    { key: 'tires', label: 'Tires' },
    { key: 'brakes', label: 'Brakes' },
    { key: 'lightsAc', label: 'Lights / AC' },
  ];

  const persistChecklist = async (
    nextChecklist: Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'>
  ) => {
    setErrorMsg(null);
    setChecklistSavedNotice(false);
    setChecklist(nextChecklist);
    const hasAny = CHECKLIST_ITEMS.some(
      ({ key }) => nextChecklist[key] === 'ok' || nextChecklist[key] === 'issue'
    );
    try {
      setIsSavingChecklist(true);
      await saveTaxiWednesdayChecklist(dateIso, hasAny ? nextChecklist : null);
      await onSaved();
      setChecklistSavedNotice(true);
      window.setTimeout(() => setChecklistSavedNotice(false), 1800);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save inspection checklist.');
    } finally {
      setIsSavingChecklist(false);
    }
  };

  const handleToggleChecklistItem = (
    key: 'oil' | 'coolant' | 'tires' | 'brakes' | 'lightsAc'
  ) => {
    if (isSavingChecklist) return;
    const current: TaxiChecklistItemStatus | undefined = checklist[key];
    const next: Omit<TaxiWednesdayChecklist, 'updatedBy' | 'updatedAt'> = { ...checklist };
    if (!current) {
      next[key] = 'ok';
    } else if (current === 'ok') {
      next[key] = 'issue';
    } else {
      delete next[key];
    }
    void persistChecklist(next);
  };

  const allChecklistOk = CHECKLIST_ITEMS.every(({ key }) => checklist[key] === 'ok');
  const checklistOkCount = CHECKLIST_ITEMS.filter(({ key }) => checklist[key] === 'ok').length;
  const checklistIssueCount = CHECKLIST_ITEMS.filter(({ key }) => checklist[key] === 'issue').length;

  const handleMarkAllChecklistOk = () => {
    if (isSavingChecklist) return;
    if (allChecklistOk) {
      void persistChecklist({});
      return;
    }
    void persistChecklist({
      oil: 'ok',
      coolant: 'ok',
      tires: 'ok',
      brakes: 'ok',
      lightsAc: 'ok',
    });
  };

  const effectivePmsTargetKm = (() => {
    if (isWednesday) {
      const trimmedOdo = odometerInput.trim();
      if (trimmedOdo !== '') {
        const parsedOdo = Number(trimmedOdo);
        if (Number.isFinite(parsedOdo) && parsedOdo >= 0 && parsedOdo <= 9999999) {
          return Math.round(parsedOdo);
        }
      }
      if (typeof existingEntry?.odometerReading === 'number' && Number.isFinite(existingEntry.odometerReading)) {
        return existingEntry.odometerReading;
      }
    }
    return latestOdometer?.reading ?? null;
  })();

  const handleSaveInlineExpense = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setExpenseErrorMsg(null);

    const parsedAmount = Number(expenseAmountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setExpenseErrorMsg('Enter an expense amount greater than 0.');
      return;
    }
    const trimmedDescription = expenseDescription.trim();
    if (!trimmedDescription) {
      setExpenseErrorMsg('Enter an expense description.');
      return;
    }

    try {
      setIsSavingExpense(true);
      await createTaxiExpense({
        date: dateIso,
        category: expenseCategory,
        amount: parsedAmount,
        description: trimmedDescription,
      });
      if (expenseCategory === 'Oil & Fluids' && syncPmsOnOilChange && effectivePmsTargetKm !== null) {
        await updateTaxiSettings({ lastPmsOdometer: effectivePmsTargetKm });
      }
      await onSaved();
      setExpenseAmountInput('');
      setExpenseDescription('');
      setSyncPmsOnOilChange(true);
      setIsAddingExpense(false);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setExpenseErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setIsSavingExpense(false);
    }
  };

  const shortDateLabel = format(parseISO(dateIso), 'MMM d');

  const renderInlineExpensesSection = () => {
    if (readOnly) return null;
    return (
      <div className="space-y-2">
        {dayExpenses.length > 0 ? (
          <div className="p-2.5 rounded-lg bg-rose-500/[0.06] border border-rose-500/25 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-300">
                <Wrench className="w-3 h-3" aria-hidden="true" />
                <span>Expenses logged on this date</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExpenseErrorMsg(null);
                  setIsAddingExpense((prev) => !prev);
                }}
                className="px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[11px] font-medium text-rose-200 transition-colors inline-flex items-center gap-1"
              >
                {isAddingExpense ? (
                  <>
                    <X className="w-3 h-3" aria-hidden="true" />
                    <span>Close</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add Expense</span>
                  </>
                )}
              </button>
            </div>
            <div className="space-y-1">
              {dayExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-2 text-xs text-zinc-300"
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <ExpenseCategoryIcon category={exp.category} className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {exp.category}: {exp.description}
                    </span>
                  </span>
                  <span className="text-rose-400 font-medium tabular-nums shrink-0">
                    -{formatPhp(exp.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setExpenseErrorMsg(null);
              setIsAddingExpense((prev) => !prev);
            }}
            className="w-full px-3 py-1.5 rounded-lg bg-zinc-950/80 hover:bg-zinc-900 border border-dashed border-zinc-800 hover:border-rose-500/40 text-xs font-medium text-zinc-400 hover:text-rose-200 transition-colors flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-rose-400/80" aria-hidden="true" />
              <span>
                {isAddingExpense
                  ? `Hide expense form for ${shortDateLabel}`
                  : `Add expense for ${shortDateLabel}`}
              </span>
            </span>
            {isAddingExpense ? (
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        )}

        {isAddingExpense && (
          <form
            ref={inlineExpenseFormRef}
            onSubmit={handleSaveInlineExpense}
            className="p-3 rounded-lg bg-zinc-950 border border-rose-500/30 space-y-2.5"
          >
            {expenseErrorMsg && (
              <p role="alert" className="text-[11px] text-rose-400">
                {expenseErrorMsg}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <CategoryDropdown
                value={expenseCategory}
                onChange={setExpenseCategory}
                ariaLabel="Expense category"
              />
              <input
                type="number"
                min="0.01"
                step="any"
                required
                aria-label="Expense amount in pesos"
                placeholder="Amount (₱)"
                value={expenseAmountInput}
                onChange={(event) => setExpenseAmountInput(event.target.value)}
                className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500 tabular-nums"
              />
            </div>
            <input
              type="text"
              required
              maxLength={200}
              aria-label="Expense description"
              placeholder={
                isWednesday
                  ? 'e.g., Coding day oil change & filter'
                  : 'e.g., Tire patch, brake pad, car wash'
              }
              value={expenseDescription}
              onChange={(event) => setExpenseDescription(event.target.value)}
              className="w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
            {expenseCategory === 'Oil & Fluids' && effectivePmsTargetKm !== null && (
              <label className="flex items-center gap-2 text-[11px] text-sky-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncPmsOnOilChange}
                  onChange={(event) => setSyncPmsOnOilChange(event.target.checked)}
                  className="accent-sky-500 rounded"
                />
                <span>
                  Also update Last Oil Change / PMS to{' '}
                  <span className="font-semibold tabular-nums">
                    {effectivePmsTargetKm.toLocaleString('en-PH')} km
                  </span>
                </span>
              </label>
            )}
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                disabled={isSavingExpense}
                onClick={() => {
                  setIsAddingExpense(false);
                  setExpenseErrorMsg(null);
                }}
                className="px-2.5 py-1 rounded-md text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingExpense}
                className="px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium disabled:opacity-50"
              >
                {isSavingExpense ? 'Saving...' : 'Save Expense'}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  };

  const wednesdayNotes = existingEntry?.wednesdayNotes ?? [];
  const driverFieldInvalid = wedDriverTouched && !wedNoteAuthorId;
  const noteFieldInvalid = wedTextTouched && wedNoteText.trim().length === 0;

  const handleAddWednesdayNote = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setWedDriverTouched(true);
    setWedTextTouched(true);

    if (!wedNoteAuthorId) {
      setErrorMsg('Select your driver name.');
      return;
    }

    const trimmedNote = wedNoteText.trim();
    if (!trimmedNote) {
      setErrorMsg('Enter a note.');
      return;
    }

    try {
      setIsSaving(true);
      await addTaxiWednesdayNote(dateIso, {
        driverId: wedNoteAuthorId === '__admin__' ? null : wedNoteAuthorId,
        text: trimmedNote,
      });
      setWedNoteText('');
      setWedTextTouched(false);
      await onSaved();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Wednesday note.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteWednesdayNote = async (noteId: string) => {
    setErrorMsg(null);
    try {
      setDeletingWedNoteId(noteId);
      await deleteTaxiWednesdayNote(dateIso, noteId);
      await onSaved();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove Wednesday note.');
    } finally {
      setDeletingWedNoteId(null);
    }
  };

  const handleClearLegacyWedNote = async () => {
    setErrorMsg(null);
    try {
      setIsSaving(true);
      await saveTaxiDay(dateIso, {
        driverId: null,
        boundary: 0,
        expectedBoundary: 0,
        shortSettled: false,
        cashbond: 0,
        note: '',
      });
      await onSaved();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear note.');
    } finally {
      setIsSaving(false);
    }
  };

  const assignedDriverOptions: DriverSelectOption[] = [
    { value: '', label: 'Unassigned' },
    ...drivers.map((driverItem) => ({
      value: driverItem.id,
      label: driverItem.name,
      dotClass: getDriverColor(driverItem.id, drivers).dot,
    })),
  ];

  const wednesdayAuthorOptions: DriverSelectOption[] = [
    ...(readOnly ? [] : [{ value: '__admin__', label: 'Admin', dotClass: 'bg-zinc-400' }]),
    ...drivers.map((driverItem) => ({
      value: driverItem.id,
      label: driverItem.name,
      dotClass: getDriverColor(driverItem.id, drivers).dot,
    })),
  ];

  const isAnySaving = isSaving || isSavingOdometer || isSavingChecklist || isSavingExpense;
  const navStepDays = readOnly ? 7 : 1;

  const handleStepDate = (direction: -1 | 1) => {
    if (!onNavigateDate || isAnySaving) return;
    const baseDate = parseISO(dateIso);
    const targetDate =
      direction < 0 ? subDays(baseDate, navStepDays) : addDays(baseDate, navStepDays);
    onNavigateDate(format(targetDate, 'yyyy-MM-dd'));
  };

  const handleDialogKeyDown = (keyEvent: React.KeyboardEvent<HTMLDialogElement>) => {
    if ((keyEvent.metaKey || keyEvent.ctrlKey) && keyEvent.key === 'Enter') {
      if (isAnySaving) return;
      const targetNode = keyEvent.target as Node | null;
      if (
        isAddingExpense &&
        inlineExpenseFormRef.current &&
        targetNode &&
        inlineExpenseFormRef.current.contains(targetNode)
      ) {
        keyEvent.preventDefault();
        inlineExpenseFormRef.current.requestSubmit();
        return;
      }
      if (!isWednesday && !readOnly && dayFormRef.current) {
        keyEvent.preventDefault();
        dayFormRef.current.requestSubmit();
      }
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="taxi-day-modal-title"
      {...({
        closedby: isAnySaving ? 'none' : 'any',
      } as Record<string, string>)}
      onKeyDown={handleDialogKeyDown}
      onCancel={(event) => {
        if (isAnySaving) {
          event.preventDefault();
        }
      }}
      onClose={onClose}
      className="w-[calc(100%-1.5rem)] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl p-0 text-zinc-100 m-auto"
    >
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800">
        <div className="flex items-center gap-1.5 min-w-0">
          {onNavigateDate && (
            <div className="flex items-center bg-zinc-950 p-0.5 rounded-lg border border-zinc-800 shrink-0">
              <button
                type="button"
                disabled={isAnySaving}
                onClick={() => handleStepDate(-1)}
                aria-label={readOnly ? 'Previous Wednesday' : 'Previous day'}
                title={readOnly ? 'Previous Wednesday' : 'Previous day'}
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={isAnySaving}
                onClick={() => handleStepDate(1)}
                aria-label={readOnly ? 'Next Wednesday' : 'Next day'}
                title={readOnly ? 'Next Wednesday' : 'Next day'}
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-40"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          <h2
            id="taxi-day-modal-title"
            className="text-sm sm:text-base font-semibold text-zinc-50 truncate"
          >
            {formattedDate}
          </h2>
          {isWednesday && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/30 shrink-0">
              Coding Day
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {isProjectedOilChangeDate && oilChangeForecast && (
        <div
          className={`mx-4 sm:mx-5 mt-4 p-3 rounded-lg border space-y-1 text-xs ${
            oilChangeForecast.tone === 'overdue'
              ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
              : oilChangeForecast.tone === 'soon'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {oilChangeForecast.remainingKm <= 0
                  ? 'Oil Change Overdue'
                  : 'Projected Oil Change Date'}
              </span>
            </span>
            <span className="tabular-nums">
              Due at {oilChangeForecast.nextDueKm.toLocaleString('en-PH')} km
            </span>
          </div>
          <div className="text-[11px] opacity-90 tabular-nums">
            {formatOilChangeEta(oilChangeForecast)}
            {oilChangeForecast.avgKmPerWeek !== null
              ? ` · Pace ~${oilChangeForecast.avgKmPerWeek.toLocaleString('en-PH')} km/wk`
              : ''}
          </div>
        </div>
      )}

      {isWednesday ? (
        <div className="p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div
              id="taxi-wed-error-alert"
              role="alert"
              className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {renderInlineExpensesSection()}

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/30 border border-rose-500/25 text-rose-200/90 text-xs">
            <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Every Wednesday is coding day. Drivers and admins can log the odometer reading and add color-coded notes below.
            </span>
          </div>

          {/* Coding Day Odometer Reading */}
          <form
            onSubmit={handleSaveOdometer}
            className="p-3 rounded-lg bg-zinc-950 border border-sky-500/25 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="taxi-wed-odometer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-300"
              >
                <Gauge className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Odometer Reading (km)</span>
              </label>
              {odometerSavedNotice && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                  <Check className="w-3 h-3" aria-hidden="true" />
                  <span>Saved</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <input
                  id="taxi-wed-odometer"
                  type="number"
                  min="0"
                  max="9999999"
                  step="1"
                  inputMode="numeric"
                  placeholder="e.g., 124580"
                  value={odometerInput}
                  onChange={(event) => setOdometerInput(event.target.value)}
                  className="w-full pl-3 pr-10 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-sky-500 tabular-nums"
                />
                <span
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500 pointer-events-none"
                  aria-hidden="true"
                >
                  km
                </span>
              </div>
              <button
                type="submit"
                disabled={isSavingOdometer}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors disabled:opacity-50 shrink-0"
              >
                {isSavingOdometer ? 'Saving...' : 'Save Odo'}
              </button>
            </div>
          </form>

          {/* Weekly Wednesday Inspection Checklist */}
          <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="text-xs font-medium text-zinc-200">Weekly Inspection</span>
                {(checklistOkCount > 0 || checklistIssueCount > 0) && (
                  <span className="text-[10px] font-medium tabular-nums text-zinc-400">
                    {checklistOkCount}/5 OK
                    {checklistIssueCount > 0 ? ` · ${checklistIssueCount} issue` : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {checklistSavedNotice && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-400">
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>Saved</span>
                  </span>
                )}
                <button
                  type="button"
                  disabled={isSavingChecklist}
                  onClick={handleMarkAllChecklistOk}
                  className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    allChecklistOk
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                      : 'bg-[#111113] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100'
                  }`}
                >
                  {allChecklistOk ? 'Clear All' : 'All OK'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {CHECKLIST_ITEMS.map(({ key, label }) => {
                const status = checklist[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={isSavingChecklist}
                    onClick={() => handleToggleChecklistItem(key)}
                    aria-pressed={Boolean(status)}
                    aria-label={`${label}: ${status === 'ok' ? 'OK' : status === 'issue' ? 'Needs check' : 'Not checked'}`}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-medium transition-colors flex items-center justify-between gap-1.5 disabled:opacity-50 ${
                      status === 'ok'
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : status === 'issue'
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-200'
                        : 'bg-[#111113] border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    {status === 'ok' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    ) : status === 'issue' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="w-3 h-3 rounded-full border border-zinc-600 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500">
              <span>Tap once for OK, twice to flag an issue.</span>
              {existingEntry?.wednesdayChecklist?.updatedBy && (
                <span className="truncate">by {existingEntry.wednesdayChecklist.updatedBy}</span>
              )}
            </div>
          </div>

          {(wednesdayNotes.length > 0 || Boolean(existingEntry?.note)) && (
            <div className="space-y-2 max-h-52 overflow-y-auto">
              {wednesdayNotes.map((noteItem) => {
                const noteTheme = getDriverColor(noteItem.driverId, drivers);
                const isDeleting = deletingWedNoteId === noteItem.id;
                return (
                  <div
                    key={noteItem.id}
                    className={`p-2.5 rounded-lg border flex items-start justify-between gap-2 ${noteTheme.noteCard}`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${noteTheme.dot}`}
                          aria-hidden="true"
                        />
                        <span className={`text-xs font-semibold ${noteTheme.noteAuthor}`}>
                          {noteItem.driverName}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-100 whitespace-pre-wrap break-words">
                        {noteItem.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isDeleting || isSaving}
                      onClick={() => handleDeleteWednesdayNote(noteItem.id)}
                      aria-label={`Remove note by ${noteItem.driverName}`}
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}

              {existingEntry?.note && (
                <div className="p-2.5 rounded-lg border border-zinc-700/60 bg-zinc-900/70 flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0 bg-zinc-400"
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-zinc-300">Admin Note</span>
                    </div>
                    <p className="text-xs text-zinc-100 whitespace-pre-wrap break-words">
                      {existingEntry.note}
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleClearLegacyWedNote}
                      aria-label="Clear admin note"
                      className="p-1.5 rounded-md text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleAddWednesdayNote} noValidate className="space-y-3 pt-1">
            <div>
              <label
                htmlFor="taxi-wed-driver"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Driver (Author)
              </label>
              <DriverSelectDropdown
                id="taxi-wed-driver"
                ariaLabel="Driver (Author)"
                value={wedNoteAuthorId}
                options={wednesdayAuthorOptions}
                placeholder="Select driver..."
                isInvalid={driverFieldInvalid}
                describedBy={driverFieldInvalid ? 'taxi-wed-error-alert' : undefined}
                onBlur={() => setWedDriverTouched(true)}
                onChange={(nextAuthorId) => {
                  setWedNoteAuthorId(nextAuthorId);
                  setWedDriverTouched(true);
                }}
              />
            </div>

            <div>
              <label
                htmlFor="taxi-wed-note-text"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Wednesday Note
              </label>
              <textarea
                id="taxi-wed-note-text"
                rows={2}
                required
                maxLength={500}
                placeholder="e.g., Coding day — oil change, brake check"
                value={wedNoteText}
                aria-invalid={noteFieldInvalid ? 'true' : 'false'}
                aria-describedby={noteFieldInvalid ? 'taxi-wed-error-alert' : undefined}
                onBlur={() => setWedTextTouched(true)}
                onChange={(event) => setWedNoteText(event.target.value)}
                className={`w-full px-3 py-2 rounded-lg bg-zinc-950 border text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none resize-none ${
                  noteFieldInvalid
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-zinc-800 focus:border-emerald-500'
                }`}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
              <button
                type="button"
                disabled={isSaving || isSavingOdometer}
                onClick={onClose}
                className="px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors disabled:opacity-50"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 text-xs sm:text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSaving ? 'Adding...' : 'Add Note'}</span>
              </button>
            </div>
          </form>
        </div>
      ) : (
        <div className="p-4 sm:p-5 space-y-4">
          {renderInlineExpensesSection()}

          <form ref={dayFormRef} onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!driverExistsInRoster && existingEntry?.driverName && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
              Previously assigned to <span className="font-medium">{existingEntry.driverName}</span> (removed from roster). Pick a current driver or Unassigned before saving.
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="taxi-day-driver"
                className="block text-xs font-medium text-zinc-300"
              >
                Assigned Driver
              </label>
              {previousDriver && driverId !== previousDriver.id && (
                <button
                  type="button"
                  onClick={() => handleDriverChange(previousDriver.id)}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[11px] font-medium text-emerald-300 transition-colors"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      getDriverColor(previousDriver.id, drivers).dot
                    }`}
                    aria-hidden="true"
                  />
                  <span>Same as prev ({previousDriver.name})</span>
                </button>
              )}
            </div>

            {drivers.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {drivers.map((driverItem) => {
                  const isActive = driverId === driverItem.id;
                  const driverTheme = getDriverColor(driverItem.id, drivers);
                  return (
                    <button
                      key={driverItem.id}
                      type="button"
                      onClick={() => handleDriverChange(isActive ? '' : driverItem.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                        isActive
                          ? `${driverTheme.badge} ring-1 ring-emerald-500/60`
                          : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${driverTheme.dot}`}
                        aria-hidden="true"
                      />
                      <span>{driverItem.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <DriverSelectDropdown
              id="taxi-day-driver"
              ariaLabel="Assigned Driver"
              value={driverId}
              options={assignedDriverOptions}
              placeholder="Unassigned"
              onChange={handleDriverChange}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="taxi-day-boundary"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Boundary Paid (₱)
              </label>
              <input
                id="taxi-day-boundary"
                type="number"
                min="0"
                step="any"
                placeholder={`e.g., ${defaultBoundary}`}
                value={boundaryInput}
                onChange={(event) => setBoundaryInput(event.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="taxi-day-expected"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Target Boundary (₱)
              </label>
              <input
                id="taxi-day-expected"
                type="number"
                min="0"
                step="any"
                disabled={!driverId}
                placeholder={driverId ? String(defaultBoundary) : '—'}
                value={driverId ? expectedBoundaryInput : ''}
                onChange={(event) => setExpectedBoundaryInput(event.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
              />
            </div>
          </div>

          {liveShortAmount > 0 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs">
              <span className="text-amber-200 font-medium tabular-nums">
                Boundary short: {formatPhp(liveShortAmount)}
              </span>
              <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shortSettled}
                  onChange={(event) => setShortSettled(event.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Settled</span>
              </label>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="taxi-day-cashbond"
                  className="text-xs font-medium text-zinc-300"
                >
                  Cashbond (₱)
                </label>
                {isSelectedDriverCapped && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300">
                    Cap reached
                  </span>
                )}
              </div>
              {driverId && (
                <button
                  type="button"
                  onClick={() =>
                    setCashbondInput(
                      Number(cashbondInput) > 0 ? '0' : String(defaultCashbond)
                    )
                  }
                  className="text-[11px] font-medium text-amber-300 hover:text-amber-200"
                >
                  {Number(cashbondInput) > 0 ? 'Set ₱0' : `Set ₱${defaultCashbond}`}
                </button>
              )}
            </div>
            <input
              id="taxi-day-cashbond"
              type="number"
              min="0"
              step="any"
              disabled={!driverId}
              placeholder={driverId ? String(defaultCashbond) : 'Assign driver first'}
              value={driverId ? cashbondInput : ''}
              onChange={(event) => setCashbondInput(event.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
            />
          </div>

          <div>
            <label
              htmlFor="taxi-day-note"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Note (Optional)
            </label>
            <textarea
              id="taxi-day-note"
              rows={2}
              maxLength={500}
              placeholder="e.g., Half-day boundary, route note, maintenance"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800">
            {existingEntry ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleClear}
                className="px-3 py-2 text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 rounded-lg transition-colors disabled:opacity-50"
              >
                Clear Day
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                title="Save (Cmd/Ctrl + Enter)"
                className="px-4 py-2 text-xs sm:text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-1.5"
              >
                <span>{isSaving ? 'Saving...' : 'Save'}</span>
                <kbd className="hidden sm:inline text-[10px] font-mono text-zinc-500">⌘↵</kbd>
              </button>
            </div>
          </div>
          </form>
        </div>
      )}
    </dialog>
  );
};
