import React, { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, Ban, Wrench, X } from 'lucide-react';
import { TaxiDayEntry, TaxiDriver, TaxiExpense } from '../types.js';
import { saveTaxiDay, UnauthorizedError } from '../api.js';
import { formatPhp, isWednesdayIso } from './TaxiCashbondPanel.js';

const DEFAULT_CASHBOND = 100;

interface TaxiDayModalProps {
  isOpen: boolean;
  dateIso: string | null;
  existingEntry: TaxiDayEntry | null;
  drivers: TaxiDriver[];
  driverBalances: Map<string, number>;
  dayExpenses: TaxiExpense[];
  defaultBoundary: number;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiDayModal: React.FC<TaxiDayModalProps> = ({
  isOpen,
  dateIso,
  existingEntry,
  drivers,
  driverBalances,
  dayExpenses,
  defaultBoundary,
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
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const driverExistsInRoster =
    !existingEntry?.driverId ||
    drivers.some((driver) => driver.id === existingEntry.driverId);

  useEffect(() => {
    if (!isOpen || !dateIso) return;
    setErrorMsg(null);

    const activeDriverId =
      existingEntry?.driverId &&
      drivers.some((driver) => driver.id === existingEntry.driverId)
        ? existingEntry.driverId
        : '';

    setDriverId(activeDriverId);
    setBoundaryInput(
      existingEntry && existingEntry.boundary > 0 ? String(existingEntry.boundary) : ''
    );
    setExpectedBoundaryInput(
      existingEntry && existingEntry.expectedBoundary && existingEntry.expectedBoundary > 0
        ? String(existingEntry.expectedBoundary)
        : activeDriverId
        ? String(defaultBoundary)
        : ''
    );
    setShortSettled(Boolean(existingEntry?.shortSettled));
    setCashbondInput(
      activeDriverId && existingEntry && existingEntry.cashbond > 0
        ? String(existingEntry.cashbond)
        : activeDriverId
        ? '0'
        : ''
    );
    setNote(existingEntry?.note ?? '');
  }, [isOpen, dateIso, existingEntry, drivers, defaultBoundary]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !dateIso) {
    return null;
  }

  const isWednesday = isWednesdayIso(dateIso);
  const formattedDate = format(parseISO(dateIso), 'EEEE, MMM d, yyyy');

  const selectedDriver = drivers.find((d) => d.id === driverId) ?? null;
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

    const nextDriver = drivers.find((d) => d.id === nextId);
    const nextBalance = nextDriver
      ? driverBalances.get(nextDriver.id) ?? nextDriver.initialCashbond
      : 0;
    const nextCapped = Boolean(
      nextDriver?.cashbondCap &&
        nextDriver.cashbondCap > 0 &&
        nextBalance >= nextDriver.cashbondCap
    );

    if (!driverId) {
      setCashbondInput(nextCapped ? '0' : String(DEFAULT_CASHBOND));
      if (boundaryInput.trim() === '') {
        setBoundaryInput(String(defaultBoundary));
      }
      if (expectedBoundaryInput.trim() === '') {
        setExpectedBoundaryInput(String(defaultBoundary));
      }
    } else if (!existingEntry) {
      setCashbondInput(nextCapped ? '0' : String(DEFAULT_CASHBOND));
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="taxi-day-modal-title"
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl"
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <h2
              id="taxi-day-modal-title"
              className="text-sm sm:text-base font-semibold text-zinc-50 truncate"
            >
              {formattedDate}
            </h2>
            {isWednesday && (
              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-rose-500/15 text-rose-300 border border-rose-500/30 shrink-0">
                Blocked
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {dayExpenses.length > 0 && (
            <div className="p-2.5 rounded-lg bg-rose-500/[0.06] border border-rose-500/25 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-rose-300">
                <Wrench className="w-3 h-3" aria-hidden="true" />
                <span>Expenses logged on this date</span>
              </div>
              {dayExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-2 text-xs text-zinc-300"
                >
                  <span className="truncate">
                    {exp.category}: {exp.description}
                  </span>
                  <span className="text-rose-400 font-medium tabular-nums shrink-0">
                    -{formatPhp(exp.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {isWednesday ? (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/30 border border-rose-500/25 text-rose-200/90 text-xs">
              <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Every Wednesday is blocked out. Driver assignment and boundary/cashbond entry are disabled — you can still save a note below.
              </span>
            </div>
          ) : (
            <>
              {!driverExistsInRoster && existingEntry?.driverName && (
                <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                  Previously assigned to <span className="font-medium">{existingEntry.driverName}</span> (removed from roster). Pick a current driver or Unassigned before saving.
                </div>
              )}

              <div>
                <label
                  htmlFor="taxi-day-driver"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Assigned Driver
                </label>
                <select
                  id="taxi-day-driver"
                  value={driverId}
                  onChange={(e) => handleDriverChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="" className="bg-zinc-950 text-zinc-300">
                    Unassigned
                  </option>
                  {drivers.map((driver) => (
                    <option
                      key={driver.id}
                      value={driver.id}
                      className="bg-zinc-950 text-zinc-100"
                    >
                      {driver.name}
                    </option>
                  ))}
                </select>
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
                    onChange={(e) => setBoundaryInput(e.target.value)}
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
                    onChange={(e) => setExpectedBoundaryInput(e.target.value)}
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
                      onChange={(e) => setShortSettled(e.target.checked)}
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
                          Number(cashbondInput) > 0 ? '0' : String(DEFAULT_CASHBOND)
                        )
                      }
                      className="text-[11px] font-medium text-amber-300 hover:text-amber-200"
                    >
                      {Number(cashbondInput) > 0 ? 'Set ₱0' : `Set ₱${DEFAULT_CASHBOND}`}
                    </button>
                  )}
                </div>
                <input
                  id="taxi-day-cashbond"
                  type="number"
                  min="0"
                  step="any"
                  disabled={!driverId}
                  placeholder={driverId ? String(DEFAULT_CASHBOND) : 'Assign driver first'}
                  value={driverId ? cashbondInput : ''}
                  onChange={(e) => setCashbondInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 disabled:opacity-45 disabled:cursor-not-allowed tabular-nums"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="taxi-day-note"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              {isWednesday ? 'Note' : 'Note (Optional)'}
            </label>
            <textarea
              id="taxi-day-note"
              rows={isWednesday ? 3 : 2}
              maxLength={500}
              placeholder={
                isWednesday
                  ? 'e.g., Coding day — oil change, brake check'
                  : 'e.g., Half-day boundary, route note, maintenance'
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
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
                {isWednesday ? 'Clear Note' : 'Clear Day'}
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
                className="px-4 py-2 text-xs sm:text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 rounded-lg transition-colors"
              >
                {isSaving ? 'Saving...' : isWednesday ? 'Save Note' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
