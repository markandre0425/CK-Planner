import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Tag } from 'lucide-react';
import type { UnitThemeConfig } from '../utils/calendarThemes.js';

interface UnitRatesPopoverProps {
  weekdayRate: number;
  weekendRate: number;
  activeTheme: UnitThemeConfig;
  onSaveRates: (rates: { weekdayRate: number; weekendRate: number }) => Promise<void> | void;
}

export const UnitRatesPopover: React.FC<UnitRatesPopoverProps> = ({
  weekdayRate,
  weekendRate,
  activeTheme,
  onSaveRates,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isFlatRate, setIsFlatRate] = useState(() => weekdayRate === weekendRate);
  const [weekdayInput, setWeekdayInput] = useState(() => String(weekdayRate));
  const [weekendInput, setWeekendInput] = useState(() => String(weekendRate));
  const [flatInput, setFlatInput] = useState(() => String(weekdayRate));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  const openPopover = () => {
    const flatActive = weekdayRate === weekendRate;
    setIsFlatRate(flatActive);
    setWeekdayInput(String(weekdayRate));
    setWeekendInput(String(weekendRate));
    setFlatInput(String(weekdayRate));
    setErrorMessage(null);
    setIsOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const handleToggleFlatRate = () => {
    setErrorMessage(null);
    setIsFlatRate((prev) => {
      const next = !prev;
      if (next) {
        const parsed = parseInt(weekdayInput, 10);
        setFlatInput(String(!Number.isNaN(parsed) && parsed > 0 ? parsed : weekdayRate));
      } else {
        const parsedFlat = parseInt(flatInput, 10);
        const fallbackWeekday = !Number.isNaN(parsedFlat) && parsedFlat > 0 ? parsedFlat : weekdayRate;
        setWeekdayInput(String(fallbackWeekday));
        if (weekendRate !== weekdayRate) {
          setWeekendInput(String(weekendRate));
        } else {
          setWeekendInput(String(fallbackWeekday));
        }
      }
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    let nextWeekday: number;
    let nextWeekend: number;

    if (isFlatRate) {
      const parsedFlat = Math.round(Number(flatInput));
      if (!Number.isFinite(parsedFlat) || parsedFlat <= 0) {
        setErrorMessage('Enter a valid flat nightly rate above ₱0.');
        return;
      }
      nextWeekday = parsedFlat;
      nextWeekend = parsedFlat;
    } else {
      const parsedWeekday = Math.round(Number(weekdayInput));
      const parsedWeekend = Math.round(Number(weekendInput));
      if (!Number.isFinite(parsedWeekday) || parsedWeekday <= 0) {
        setErrorMessage('Enter a valid weekday rate above ₱0.');
        return;
      }
      if (!Number.isFinite(parsedWeekend) || parsedWeekend <= 0) {
        setErrorMessage('Enter a valid weekend / peak rate above ₱0.');
        return;
      }
      nextWeekday = parsedWeekday;
      nextWeekend = parsedWeekend;
    }

    try {
      setIsSaving(true);
      await onSaveRates({ weekdayRate: nextWeekday, weekendRate: nextWeekend });
      setIsOpen(false);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save rates.');
    } finally {
      setIsSaving(false);
    }
  };

  const isCurrentlyFlat = weekdayRate === weekendRate;
  const compactSummary = isCurrentlyFlat
    ? `₱${weekdayRate.toLocaleString('en-US')} flat`
    : `₱${weekdayRate.toLocaleString('en-US')}/₱${weekendRate.toLocaleString('en-US')}`;

  return (
    <div className="sm:relative" ref={anchorRef}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={`Configure Unit 4-224 nightly rates (${compactSummary})`}
        onClick={() => (isOpen ? setIsOpen(false) : openPopover())}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface)] text-xs font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
        title={`Nightly rates: ${compactSummary}`}
      >
        <Tag className="w-3.5 h-3.5 text-[var(--unit-accent-text)] shrink-0" aria-hidden="true" />
        <span>Rates</span>
        <span className="hidden md:inline text-[11px] text-[var(--unit-muted)] tabular-nums">
          {compactSummary}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Unit 4-224 Nightly Rates"
          className="absolute inset-x-0 top-full mt-2 sm:inset-x-auto sm:right-0 sm:w-80 rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-3.5 z-50"
        >
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--unit-border)]">
              <div>
                <h3 className="text-xs font-semibold text-[var(--unit-fg)]">
                  Unit 4-224 Nightly Rates
                </h3>
                <p className="text-[11px] text-[var(--unit-muted)]">
                  Auto-fills Booking Modal, Copy Open Dates &amp; Generator
                </p>
              </div>
            </div>

            {/* Flat Rate Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] px-2.5 py-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--unit-fg)]">Flat Rate</div>
                <div className="text-[11px] text-[var(--unit-muted)]">
                  Same nightly rate for every day
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isFlatRate}
                aria-label="Toggle flat nightly rate"
                onClick={handleToggleFlatRate}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:ring-2 ${activeTheme.focusRing} ${
                  isFlatRate
                    ? 'bg-[var(--unit-accent)] border-[var(--unit-accent)]'
                    : 'bg-[var(--unit-surface-muted)] border-[var(--unit-border)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                    isFlatRate ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {isFlatRate ? (
              <div className="space-y-1">
                <label
                  htmlFor="unit-flat-rate-input"
                  className="block text-[11px] font-medium text-[var(--unit-muted)]"
                >
                  Flat Nightly Rate (₱)
                </label>
                <input
                  id="unit-flat-rate-input"
                  type="number"
                  min={1}
                  step={50}
                  value={flatInput}
                  onChange={(e) => setFlatInput(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs font-mono tabular-nums text-[var(--unit-fg)] focus:outline-none focus:border-[var(--unit-accent)]"
                  required
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="unit-weekday-rate-input"
                    className="block text-[11px] font-medium text-[var(--unit-muted)]"
                  >
                    Weekday Rate (₱)
                  </label>
                  <input
                    id="unit-weekday-rate-input"
                    type="number"
                    min={1}
                    step={50}
                    value={weekdayInput}
                    onChange={(e) => setWeekdayInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs font-mono tabular-nums text-[var(--unit-fg)] focus:outline-none focus:border-[var(--unit-accent)]"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="unit-weekend-rate-input"
                    className="block text-[11px] font-medium text-[var(--unit-muted)]"
                  >
                    Weekend / Peak (₱)
                  </label>
                  <input
                    id="unit-weekend-rate-input"
                    type="number"
                    min={1}
                    step={50}
                    value={weekendInput}
                    onChange={(e) => setWeekendInput(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs font-mono tabular-nums text-[var(--unit-fg)] focus:outline-none focus:border-[var(--unit-accent)]"
                    required
                  />
                </div>
              </div>
            )}

            {errorMessage && (
              <p role="alert" className="text-[11px] text-rose-400 font-medium">
                {errorMessage}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] text-xs font-medium text-[var(--unit-fg)] hover:opacity-85 transition-opacity"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-3 py-1.5 rounded-lg bg-[var(--unit-accent)] text-white text-xs font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save Rates'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
