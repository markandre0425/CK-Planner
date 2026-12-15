import React, { useEffect, useMemo, useRef, useState } from 'react';
import { eachDayOfInterval, format, parseISO } from 'date-fns';
import { AlertTriangle, CalendarRange, X } from 'lucide-react';
import { TaxiDayEntry, TaxiDriver } from '../types.js';
import { saveTaxiDay, UnauthorizedError } from '../api.js';
import { isWednesdayIso } from './TaxiCashbondPanel.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';

interface TaxiQuickFillModalProps {
  isOpen: boolean;
  drivers: TaxiDriver[];
  daysByDate: Map<string, TaxiDayEntry>;
  driverBalances: Map<string, number>;
  defaultBoundary: number;
  defaultCashbond: number;
  initialStartDate: string;
  initialEndDate: string;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiQuickFillModal: React.FC<TaxiQuickFillModalProps> = ({
  isOpen,
  drivers,
  daysByDate,
  driverBalances,
  defaultBoundary,
  defaultCashbond,
  initialStartDate,
  initialEndDate,
  onClose,
  onSaved,
  onUnauthorized,
}) => {
  const [driverId, setDriverId] = useState<string>(() => (drivers.length === 1 ? drivers[0].id : ''));
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [boundaryInput, setBoundaryInput] = useState(String(defaultBoundary));
  const [cashbondInput, setCashbondInput] = useState(String(defaultCashbond));
  const [skipLogged, setSkipLogged] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const defaultDriverId = drivers.length === 1 ? drivers[0].id : '';
    setDriverId(defaultDriverId);
    setStartDate(initialStartDate);
    setEndDate(initialEndDate);
    setBoundaryInput(String(defaultBoundary));
    setCashbondInput(String(defaultCashbond));
    setSkipLogged(true);
  }, [isOpen, drivers, initialStartDate, initialEndDate, defaultBoundary, defaultCashbond]);

  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (!isOpen || !dialogElement) return;
    if (!dialogElement.open) {
      dialogElement.showModal();
    }
  }, [isOpen]);

  const handleSelectDriver = (nextId: string) => {
    setDriverId(nextId);
    const driver = drivers.find((d) => d.id === nextId);
    if (!driver) return;
    const balance = driverBalances.get(driver.id) ?? driver.initialCashbond;
    const isCapped = Boolean(driver.cashbondCap && driver.cashbondCap > 0 && balance >= driver.cashbondCap);
    setCashbondInput(isCapped ? '0' : String(defaultCashbond));
  };

  const preview = useMemo(() => {
    if (!startDate || !endDate || startDate > endDate) {
      return { valid: false, targetDates: [] as string[], skippedWednesdays: 0, skippedExisting: 0 };
    }
    try {
      const intervalDays = eachDayOfInterval({
        start: parseISO(startDate),
        end: parseISO(endDate),
      });
      if (intervalDays.length > 62) {
        return { valid: false, targetDates: [] as string[], skippedWednesdays: 0, skippedExisting: 0, tooLong: true };
      }
      const targetDates: string[] = [];
      let skippedWednesdays = 0;
      let skippedExisting = 0;

      for (const dayDate of intervalDays) {
        const iso = format(dayDate, 'yyyy-MM-dd');
        if (isWednesdayIso(iso)) {
          skippedWednesdays += 1;
          continue;
        }
        const existing = daysByDate.get(iso);
        const alreadyLogged =
          Boolean(existing?.driverId) ||
          (existing?.boundary ?? 0) > 0 ||
          (existing?.cashbond ?? 0) > 0;
        if (skipLogged && alreadyLogged) {
          skippedExisting += 1;
          continue;
        }
        targetDates.push(iso);
      }

      return { valid: true, targetDates, skippedWednesdays, skippedExisting };
    } catch {
      return { valid: false, targetDates: [] as string[], skippedWednesdays: 0, skippedExisting: 0 };
    }
  }, [startDate, endDate, daysByDate, skipLogged]);

  if (!isOpen) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (!driverId) {
      setErrorMsg('Select a driver to assign.');
      return;
    }
    if (!preview.valid) {
      setErrorMsg(
        preview.tooLong
          ? 'Select a range of 62 days or fewer.'
          : 'End date must be on or after start date.'
      );
      return;
    }
    if (preview.targetDates.length === 0) {
      setErrorMsg('No eligible driving days in the selected range.');
      return;
    }

    const boundaryVal = boundaryInput.trim() === '' ? 0 : Number(boundaryInput);
    const cashbondVal = cashbondInput.trim() === '' ? 0 : Number(cashbondInput);
    if (!Number.isFinite(boundaryVal) || boundaryVal < 0 || !Number.isFinite(cashbondVal) || cashbondVal < 0) {
      setErrorMsg('Boundary and cashbond must be 0 or greater.');
      return;
    }

    try {
      setIsSaving(true);
      await Promise.all(
        preview.targetDates.map((iso) =>
          saveTaxiDay(iso, {
            driverId,
            boundary: boundaryVal,
            expectedBoundary: boundaryVal,
            shortSettled: false,
            cashbond: cashbondVal,
            note: '',
          })
        )
      );
      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to batch-fill days.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="taxi-quick-fill-title"
      onCancel={(event) => {
        if (isSaving) event.preventDefault();
      }}
      onClose={onClose}
      className="w-[calc(100%-1.5rem)] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl p-0 text-zinc-100 m-auto"
    >
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800">
        <div className="flex items-center gap-2">
          <CalendarRange className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          <h2 id="taxi-quick-fill-title" className="text-sm sm:text-base font-semibold text-zinc-50">
            Quick-Fill Driving Days
          </h2>
        </div>
        <button
          type="button"
          aria-label="Close quick-fill dialog"
          disabled={isSaving}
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

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-zinc-300">Driver</span>
          <div className="flex flex-wrap gap-1.5">
            {drivers.map((driverItem) => {
              const isActive = driverId === driverItem.id;
              const driverTheme = getDriverColor(driverItem.id, drivers);
              return (
                <button
                  key={driverItem.id}
                  type="button"
                  onClick={() => handleSelectDriver(driverItem.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="qf-start" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Start Date
            </label>
            <input
              id="qf-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label htmlFor="qf-end" className="block text-xs font-medium text-zinc-300 mb-1.5">
              End Date
            </label>
            <input
              id="qf-end"
              type="date"
              required
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="qf-boundary" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Daily Boundary (₱)
            </label>
            <input
              id="qf-boundary"
              type="number"
              min="0"
              step="any"
              required
              value={boundaryInput}
              onChange={(e) => setBoundaryInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-emerald-500 tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="qf-cashbond" className="block text-xs font-medium text-zinc-300 mb-1.5">
              Daily Cashbond (₱)
            </label>
            <input
              id="qf-cashbond"
              type="number"
              min="0"
              step="any"
              required
              value={cashbondInput}
              onChange={(e) => setCashbondInput(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500 tabular-nums"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={skipLogged}
            onChange={(e) => setSkipLogged(e.target.checked)}
            className="accent-emerald-500 rounded"
          />
          <span>Skip days already logged (only fill unlogged days)</span>
        </label>

        {preview.valid && (
          <div className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 tabular-nums">
            Will log{' '}
            <span className="font-semibold text-emerald-400">
              {preview.targetDates.length}{' '}
              {preview.targetDates.length === 1 ? 'driving day' : 'driving days'}
            </span>
            {(preview.skippedWednesdays > 0 || preview.skippedExisting > 0) && (
              <span className="text-zinc-500">
                {' '}
                (skipping{' '}
                {[
                  preview.skippedWednesdays > 0
                    ? `${preview.skippedWednesdays} Wed`
                    : null,
                  preview.skippedExisting > 0
                    ? `${preview.skippedExisting} logged`
                    : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                )
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-3.5 py-2 text-xs sm:text-sm font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !driverId || !preview.valid || preview.targetDates.length === 0}
            className="px-4 py-2 text-xs sm:text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 rounded-lg transition-colors"
          >
            {isSaving
              ? 'Filling...'
              : `Fill ${preview.targetDates.length} ${preview.targetDates.length === 1 ? 'Day' : 'Days'}`}
          </button>
        </div>
      </form>
    </dialog>
  );
};
