import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Lock, X } from 'lucide-react';
import { TaxiDriver, TaxiDriverColor } from '../types.js';
import { UnauthorizedError, updateTaxiDriverColor } from '../api.js';
import { TAXI_DRIVER_COLOR_OPTIONS } from '../utils/taxiDriverColors.js';

interface TaxiDriverColorModalProps {
  driver: TaxiDriver | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiDriverColorModal: React.FC<TaxiDriverColorModalProps> = ({
  driver,
  isAdmin,
  onClose,
  onSaved,
  onUnauthorized,
}) => {
  const isOpen = Boolean(driver);
  const [selectedColor, setSelectedColor] = useState<TaxiDriverColor | null>(
    driver?.color ?? null
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!driver) return;
    setSelectedColor(driver.color ?? null);
    setErrorMsg(null);
  }, [driver]);

  useEffect(() => {
    const dialogElement = dialogRef.current;
    if (!isOpen || !dialogElement) return;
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
  }, [isOpen, isSaving]);

  if (!driver) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    if (!selectedColor) {
      setErrorMsg('Select a color first.');
      return;
    }

    try {
      setIsSaving(true);
      await updateTaxiDriverColor(driver.id, selectedColor);
      await onSaved();
      onClose();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save driver color.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="taxi-driver-color-modal-title"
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
        <h2
          id="taxi-driver-color-modal-title"
          className="text-sm sm:text-base font-semibold text-zinc-50 truncate"
        >
          Color Code · {driver.name}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          disabled={isSaving}
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-50 shrink-0"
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

        {isAdmin ? (
          <div className="p-3 rounded-lg bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-300">
            Admin access: you can update this driver&apos;s color code anytime.
          </div>
        ) : (
          <div
            role="note"
            className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-200 text-xs"
          >
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="font-semibold">One-time color choice:</strong> You can only
              choose your color once. After confirming, only the admin can change it.
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {TAXI_DRIVER_COLOR_OPTIONS.map((option) => {
            const isSelected = selectedColor === option.key;
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedColor(option.key)}
                className={`px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                  isSelected
                    ? `${option.theme.badge} ring-1 ring-white/30`
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${option.theme.dot}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{option.label}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-900 text-xs font-medium transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !selectedColor}
            className="px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            {!isAdmin && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>
              {isSaving
                ? 'Saving...'
                : isAdmin
                ? 'Save Color'
                : 'Confirm & Lock Color'}
            </span>
          </button>
        </div>
      </form>
    </dialog>
  );
};
