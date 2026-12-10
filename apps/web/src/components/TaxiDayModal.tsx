import React, { useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, Ban, Plus, Trash2, Wrench, X } from 'lucide-react';
import { TaxiDayEntry, TaxiDriver, TaxiExpense } from '../types.js';
import {
  addTaxiWednesdayNote,
  deleteTaxiWednesdayNote,
  saveTaxiDay,
  UnauthorizedError,
} from '../api.js';
import { formatPhp, isWednesdayIso } from './TaxiCashbondPanel.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';

interface TaxiDayModalProps {
  isOpen: boolean;
  readOnly?: boolean;
  dateIso: string | null;
  existingEntry: TaxiDayEntry | null;
  drivers: TaxiDriver[];
  driverBalances: Map<string, number>;
  dayExpenses: TaxiExpense[];
  defaultBoundary: number;
  defaultCashbond: number;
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
  defaultBoundary,
  defaultCashbond,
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
  const [deletingWedNoteId, setDeletingWedNoteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const driverExistsInRoster =
    !existingEntry?.driverId ||
    drivers.some((driver) => driver.id === existingEntry.driverId);

  useEffect(() => {
    if (!isOpen || !dateIso) return;
    setWedNoteAuthorId(
      readOnly ? (drivers.length === 1 ? drivers[0].id : '') : '__admin__'
    );
    setWedNoteText('');
    setWedDriverTouched(false);
    setWedTextTouched(false);
  }, [isOpen, dateIso, readOnly, drivers]);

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
      if (!isSaving && pressedOutside && isOutsideDialog(event)) {
        dialogElement.close();
      }
    };

    dialogElement.addEventListener('pointerdown', handlePointerDown);
    dialogElement.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialogElement.removeEventListener('pointerdown', handlePointerDown);
      dialogElement.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen, dateIso, isSaving]);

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="taxi-day-modal-title"
      {...({ closedby: isSaving ? 'none' : 'any' } as Record<string, string>)}
      onCancel={(event) => {
        if (isSaving) {
          event.preventDefault();
        }
      }}
      onClose={onClose}
      className="w-[calc(100%-1.5rem)] sm:w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl p-0 text-zinc-100 m-auto"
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

            {!readOnly && dayExpenses.length > 0 && (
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

            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-950/30 border border-rose-500/25 text-rose-200/90 text-xs">
              <Ban className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Every Wednesday is blocked out. Drivers and admins can add color-coded notes below.
              </span>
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
                <select
                  id="taxi-wed-driver"
                  required
                  value={wedNoteAuthorId}
                  aria-invalid={driverFieldInvalid ? 'true' : 'false'}
                  aria-describedby={driverFieldInvalid ? 'taxi-wed-error-alert' : undefined}
                  onBlur={() => setWedDriverTouched(true)}
                  onChange={(e) => {
                    setWedNoteAuthorId(e.target.value);
                    setWedDriverTouched(true);
                  }}
                  className={`w-full px-3 py-2 rounded-lg bg-zinc-950 border text-sm text-zinc-100 focus:outline-none ${
                    driverFieldInvalid
                      ? 'border-rose-500 focus:border-rose-400'
                      : 'border-zinc-800 focus:border-emerald-500'
                  }`}
                >
                  {readOnly && (
                    <option value="" className="bg-zinc-950 text-zinc-400">
                      Select driver...
                    </option>
                  )}
                  {!readOnly && (
                    <option value="__admin__" className="bg-zinc-950 text-zinc-200">
                      Admin
                    </option>
                  )}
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
                  onChange={(e) => setWedNoteText(e.target.value)}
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
                  disabled={isSaving}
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
                  onChange={(e) => setCashbondInput(e.target.value)}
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
                className="px-4 py-2 text-xs sm:text-sm font-medium bg-zinc-100 hover:bg-white text-zinc-950 disabled:opacity-50 rounded-lg transition-colors"
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </form>
        )}
    </dialog>
  );
};
