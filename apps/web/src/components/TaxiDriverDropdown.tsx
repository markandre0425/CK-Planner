import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Trash2, Users } from 'lucide-react';
import { TaxiDriver } from '../types.js';
import { createTaxiDriver, deleteTaxiDriver, UnauthorizedError } from '../api.js';
import { formatPhp } from './TaxiCashbondPanel.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';

interface TaxiDriverDropdownProps {
  readOnly?: boolean;
  drivers: TaxiDriver[];
  driverBalances: Map<string, number>;
  selectedDriverId: string | 'all';
  onSelectDriver: (driverId: string | 'all') => void;
  onDriversChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiDriverDropdown: React.FC<TaxiDriverDropdownProps> = ({
  readOnly = false,
  drivers,
  driverBalances,
  selectedDriverId,
  onSelectDriver,
  onDriversChanged,
  onUnauthorized,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [newDriverName, setNewDriverName] = useState('');
  const [initialCashbond, setInitialCashbond] = useState('');
  const [cashbondCap, setCashbondCap] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const activeDriver =
    selectedDriverId === 'all'
      ? null
      : drivers.find((driver) => driver.id === selectedDriverId) ?? null;

  const selectableDriverIds: Array<string | 'all'> = ['all', ...drivers.map((driver) => driver.id)];

  const handleTriggerKeyDown = (keyEvent: React.KeyboardEvent<HTMLButtonElement>) => {
    if (keyEvent.key === 'ArrowDown' || keyEvent.key === 'ArrowUp') {
      keyEvent.preventDefault();
      const step = keyEvent.key === 'ArrowDown' ? 1 : -1;
      if (!isOpen) {
        const selectedIdx = selectableDriverIds.indexOf(selectedDriverId);
        setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
        setErrorMsg(null);
        setConfirmDeleteId(null);
        setIsOpen(true);
        return;
      }
      setHighlightedIndex((prevIdx) => {
        const count = selectableDriverIds.length;
        const baseIdx = prevIdx < 0 ? 0 : prevIdx;
        return (baseIdx + step + count) % count;
      });
    } else if (keyEvent.key === 'Enter' && isOpen) {
      keyEvent.preventDefault();
      const chosenIdx = highlightedIndex >= 0 ? highlightedIndex : 0;
      const chosenDriverId = selectableDriverIds[chosenIdx];
      if (chosenDriverId !== undefined) {
        onSelectDriver(chosenDriverId);
      }
      setIsOpen(false);
    } else if (keyEvent.key === 'Escape' && isOpen) {
      keyEvent.preventDefault();
      setIsOpen(false);
    }
  };

  const handleAddDriver = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);

    const trimmed = newDriverName.trim();
    if (!trimmed) {
      setErrorMsg('Enter a driver name.');
      return;
    }

    const startAmount = initialCashbond.trim() === '' ? 0 : Number(initialCashbond);
    if (!Number.isFinite(startAmount) || startAmount < 0) {
      setErrorMsg('Starting cashbond must be 0 or greater.');
      return;
    }

    const parsedCap =
      cashbondCap.trim() === '' ? null : Number(cashbondCap);
    if (parsedCap !== null && (!Number.isFinite(parsedCap) || parsedCap < 0)) {
      setErrorMsg('Bond cap must be 0 or greater.');
      return;
    }

    try {
      setIsAdding(true);
      await createTaxiDriver(
        trimmed,
        startAmount,
        parsedCap === 0 ? null : parsedCap
      );
      await onDriversChanged();
      setNewDriverName('');
      setInitialCashbond('');
      setCashbondCap('');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add driver.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleRemoveDriver = async (driverId: string) => {
    setErrorMsg(null);
    try {
      setDeletingId(driverId);
      await deleteTaxiDriver(driverId);
      setConfirmDeleteId(null);
      if (selectedDriverId === driverId) {
        onSelectDriver('all');
      }
      await onDriversChanged();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove driver.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setErrorMsg(null);
          setConfirmDeleteId(null);
          setIsOpen((prev) => {
            const nextOpen = !prev;
            if (nextOpen) {
              const selectedIdx = selectableDriverIds.indexOf(selectedDriverId);
              setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
            }
            return nextOpen;
          });
        }}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={panelId}
        className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 transition-colors flex items-center justify-between gap-2"
      >
        <span className="flex items-center gap-1.5 truncate">
          <Users className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
          <span className="text-zinc-400">Driver:</span>
          {activeDriver && (
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${getDriverColor(activeDriver.id, drivers).dot}`}
              aria-hidden="true"
            />
          )}
          <span className="truncate text-zinc-100">
            {activeDriver ? activeDriver.name : 'All Drivers'}
          </span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={panelId}
          className="absolute right-0 mt-1.5 w-full sm:w-80 bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl z-30 p-2.5 space-y-2"
        >
          {/* Filter Options */}
          <div role="listbox" aria-label="Filter by driver" className="max-h-56 overflow-y-auto space-y-1">
            <button
              type="button"
              role="option"
              aria-selected={selectedDriverId === 'all'}
              onMouseEnter={() => setHighlightedIndex(0)}
              onClick={() => {
                onSelectDriver('all');
                setIsOpen(false);
              }}
              className={`w-full px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors ${
                selectedDriverId === 'all'
                  ? 'bg-zinc-800 text-zinc-50'
                  : highlightedIndex === 0
                  ? 'bg-zinc-900 text-zinc-100'
                  : 'text-zinc-300 hover:bg-zinc-900'
              } ${highlightedIndex === 0 ? 'ring-1 ring-inset ring-emerald-500/70' : ''}`}
            >
              <span>All Drivers ({drivers.length})</span>
              {selectedDriverId === 'all' && (
                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              )}
            </button>

            {drivers.map((driver, driverIdx) => {
              const optionIndex = driverIdx + 1;
              const isSelected = selectedDriverId === driver.id;
              const isHighlighted = highlightedIndex === optionIndex;
              const isConfirming = confirmDeleteId === driver.id;
              const balance = driverBalances.get(driver.id) ?? driver.initialCashbond;

              return (
                <div
                  key={driver.id}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(optionIndex)}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg transition-colors ${
                    isSelected
                      ? 'bg-zinc-800 text-zinc-50'
                      : isHighlighted
                      ? 'bg-zinc-900 text-zinc-100'
                      : 'hover:bg-zinc-900/80 text-zinc-300'
                  } ${isHighlighted ? 'ring-1 ring-inset ring-emerald-500/70' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDriver(driver.id);
                      setIsOpen(false);
                    }}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${getDriverColor(driver.id, drivers).dot}`}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{driver.name}</span>
                    </span>
                    <span className="text-[11px] text-amber-300/90 tabular-nums shrink-0">
                      {formatPhp(balance)}
                    </span>
                  </button>

                  {!readOnly && (isConfirming ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={deletingId === driver.id}
                        onClick={() => handleRemoveDriver(driver.id)}
                        className="px-2 py-1 rounded text-[10px] font-medium bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
                      >
                        {deletingId === driver.id ? '...' : 'Remove'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-1 rounded text-[10px] text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(driver.id)}
                      aria-label={`Remove driver ${driver.name}`}
                      title={`Remove ${driver.name}`}
                      className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              );
            })}
          </div>

          {/* Add Driver Inline Form */}
          {!readOnly && (
          <form onSubmit={handleAddDriver} className="pt-2.5 border-t border-zinc-800 space-y-2.5">
            {errorMsg && <p className="text-[11px] text-rose-400">{errorMsg}</p>}
            <div>
              <label
                htmlFor="taxi-new-driver-name"
                className="block text-[11px] font-medium text-zinc-400 mb-1"
              >
                Driver Name
              </label>
              <input
                id="taxi-new-driver-name"
                type="text"
                maxLength={80}
                placeholder="e.g., Juan Dela Cruz"
                value={newDriverName}
                onChange={(e) => setNewDriverName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                <label
                  htmlFor="taxi-new-driver-cashbond"
                  className="text-[11px] font-medium text-zinc-400"
                >
                  Cashbond Amount (₱)
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {[0, 1000, 2000, 5000].map((preset) => (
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

              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <span
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-500 pointer-events-none"
                    aria-hidden="true"
                  >
                    ₱
                  </span>
                  <input
                    id="taxi-new-driver-cashbond"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="0"
                    value={initialCashbond}
                    onChange={(e) => setInitialCashbond(e.target.value)}
                    className="w-full pl-6 pr-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 tabular-nums"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isAdding}
                  className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors disabled:opacity-50 inline-flex items-center justify-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isAdding ? 'Adding...' : 'Add Driver'}</span>
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="taxi-new-driver-cap"
                className="block text-[11px] font-medium text-zinc-400 mb-1"
              >
                Bond Cap (₱, optional)
              </label>
              <input
                id="taxi-new-driver-cap"
                type="number"
                min="0"
                step="any"
                placeholder="No cap (e.g., 5000)"
                value={cashbondCap}
                onChange={(e) => setCashbondCap(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tabular-nums"
              />
            </div>
          </form>
          )}
        </div>
      )}
    </div>
  );
};
