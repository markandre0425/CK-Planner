import React, { useEffect, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { createTaxiDriver, UnauthorizedError } from '../api.js';

interface TaxiAddDriverModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDriverCreated: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

const CASHBOND_PRESETS = [0, 1000, 2000, 5000];

export const TaxiAddDriverModal: React.FC<TaxiAddDriverModalProps> = ({
  isOpen,
  onClose,
  onDriverCreated,
  onUnauthorized,
}) => {
  const [driverName, setDriverName] = useState('');
  const [initialCashbond, setInitialCashbond] = useState('');
  const [cashbondCap, setCashbondCap] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDriverName('');
    setInitialCashbond('');
    setCashbondCap('');
    setErrorMsg(null);
  }, [isOpen]);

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

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    const trimmed = driverName.trim();
    if (!trimmed) {
      setErrorMsg('Enter a driver name.');
      return;
    }

    const startAmount = initialCashbond.trim() === '' ? 0 : Number(initialCashbond);
    if (!Number.isFinite(startAmount) || startAmount < 0) {
      setErrorMsg('Starting cashbond must be 0 or greater.');
      return;
    }

    const parsedCap = cashbondCap.trim() === '' ? null : Number(cashbondCap);
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 0)) {
      setErrorMsg('Bond cap must be 0 or greater.');
      return;
    }

    try {
      setIsSaving(true);
      await createTaxiDriver(
        trimmed,
        startAmount,
        parsedCap === 0 ? null : parsedCap
      );
      await onDriverCreated();
      onClose();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add driver.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="taxi-add-driver-modal-title"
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
            id="taxi-add-driver-modal-title"
            className="text-sm sm:text-base font-semibold text-zinc-50"
          >
            Add Driver
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={isSaving}
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <label
              htmlFor="taxi-modal-driver-name"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Driver Name
            </label>
            <input
              id="taxi-modal-driver-name"
              type="text"
              maxLength={80}
              autoFocus
              placeholder="e.g., Juan Dela Cruz"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <label
                htmlFor="taxi-modal-driver-cashbond"
                className="text-xs font-medium text-zinc-300"
              >
                Starting Cashbond (₱)
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {CASHBOND_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInitialCashbond(String(preset))}
                    className={`px-2 py-1 sm:px-1.5 sm:py-0.5 rounded text-[10px] font-medium border transition-colors ${
                      initialCashbond === String(preset)
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    ₱{preset.toLocaleString('en-PH')}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <span
                className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-500 pointer-events-none"
                aria-hidden="true"
              >
                ₱
              </span>
              <input
                id="taxi-modal-driver-cashbond"
                type="number"
                min="0"
                step="any"
                placeholder="0"
                value={initialCashbond}
                onChange={(e) => setInitialCashbond(e.target.value)}
                className="w-full pl-7 pr-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="taxi-modal-driver-cap"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Bond Cap (₱, optional)
            </label>
            <input
              id="taxi-modal-driver-cap"
              type="number"
              min="0"
              step="any"
              placeholder="No cap (e.g., 5000)"
              value={cashbondCap}
              onChange={(e) => setCashbondCap(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tabular-nums"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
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
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSaving ? 'Adding...' : 'Add Driver'}</span>
            </button>
          </div>
        </form>
    </dialog>
  );
};
