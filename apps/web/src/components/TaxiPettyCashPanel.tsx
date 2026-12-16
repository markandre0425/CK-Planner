import React, { useEffect, useState } from 'react';
import { format } from 'date-fns';
import {
  ArrowUpRight,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  TaxiExpense,
  TaxiPettyCashEntry,
  TaxiPettyCashEntryType,
} from '../types.js';
import {
  createTaxiPettyCashEntry,
  deleteTaxiPettyCashEntry,
  UnauthorizedError,
  updateTaxiSettings,
} from '../api.js';
import { formatPhp } from './TaxiCashbondPanel.js';

export interface PettyCashSummary {
  balance: number;
  totalTopups: number;
  totalWithdrawals: number;
  totalAdjustments: number;
  totalSpent: number;
  lowBalance: boolean;
  negative: boolean;
}

export function computePettyCashSummary(
  entries: TaxiPettyCashEntry[],
  expenses: TaxiExpense[],
  lowThreshold = 500
): PettyCashSummary {
  let totalTopups = 0;
  let totalWithdrawals = 0;
  let totalAdjustments = 0;

  for (const entry of entries) {
    const amt = Number(entry.amount) || 0;
    if (entry.type === 'topup') {
      totalTopups += Math.max(0, amt);
    } else if (entry.type === 'withdrawal') {
      totalWithdrawals += Math.max(0, amt);
    } else if (entry.type === 'adjustment') {
      totalAdjustments += amt;
    }
  }

  let totalSpent = 0;
  for (const exp of expenses) {
    if (exp.status === 'pending' || exp.status === 'rejected') continue;
    if (exp.paymentSource !== 'petty_cash') continue;
    totalSpent += Math.max(0, exp.amount || 0);
  }

  totalTopups = Math.round(totalTopups * 100) / 100;
  totalWithdrawals = Math.round(totalWithdrawals * 100) / 100;
  totalAdjustments = Math.round(totalAdjustments * 100) / 100;
  totalSpent = Math.round(totalSpent * 100) / 100;

  const balance =
    Math.round((totalTopups - totalWithdrawals + totalAdjustments - totalSpent) * 100) / 100;
  const negative = balance < 0;
  const lowBalance = !negative && balance <= lowThreshold;

  return {
    balance,
    totalTopups,
    totalWithdrawals,
    totalAdjustments,
    totalSpent,
    lowBalance,
    negative,
  };
}

interface TaxiPettyCashPanelProps {
  entries: TaxiPettyCashEntry[];
  expenses: TaxiExpense[];
  lowThreshold: number;
  onStateChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

type PettyFilter = 'all' | 'topup' | 'expense' | 'other';

export const TaxiPettyCashPanel: React.FC<TaxiPettyCashPanelProps> = ({
  entries,
  expenses,
  lowThreshold,
  onStateChanged,
  onUnauthorized,
}) => {
  const [formMode, setFormMode] = useState<TaxiPettyCashEntryType | null>(null);
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [amountInput, setAmountInput] = useState('');
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isEditingThreshold, setIsEditingThreshold] = useState(false);
  const [thresholdInput, setThresholdInput] = useState(String(lowThreshold));
  const [isSavingThreshold, setIsSavingThreshold] = useState(false);

  const [filter, setFilter] = useState<PettyFilter>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isEditingThreshold) {
      setThresholdInput(String(lowThreshold));
    }
  }, [lowThreshold, isEditingThreshold]);

  const summary = computePettyCashSummary(entries, expenses, lowThreshold);

  const openForm = (mode: TaxiPettyCashEntryType) => {
    setErrorMsg(null);
    if (formMode === mode) {
      setFormMode(null);
      return;
    }
    setFormMode(mode);
    setDate(format(new Date(), 'yyyy-MM-dd'));
    setAmountInput('');
    setNote('');
  };

  const handleSaveEntry = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!formMode) return;
    setErrorMsg(null);

    const parsedAmount = Number(amountInput);
    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount === 0 ||
      (formMode !== 'adjustment' && parsedAmount <= 0)
    ) {
      setErrorMsg(
        formMode === 'adjustment'
          ? 'Enter a non-zero adjustment amount (e.g., 50 or -50).'
          : 'Enter an amount greater than 0.'
      );
      return;
    }
    if (!date) {
      setErrorMsg('Select a date.');
      return;
    }
    if (!note.trim()) {
      setErrorMsg('Enter a short note.');
      return;
    }

    try {
      setIsSaving(true);
      await createTaxiPettyCashEntry({
        date,
        type: formMode,
        amount: parsedAmount,
        note: note.trim(),
      });
      await onStateChanged();
      setFormMode(null);
      setAmountInput('');
      setNote('');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save petty cash entry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveThreshold = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    const parsed = thresholdInput.trim() === '' ? NaN : Number(thresholdInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setErrorMsg('Low alert threshold must be 0 or greater.');
      return;
    }

    try {
      setIsSavingThreshold(true);
      await updateTaxiSettings({ pettyCashLowThreshold: parsed });
      await onStateChanged();
      setIsEditingThreshold(false);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update low alert threshold.');
    } finally {
      setIsSavingThreshold(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    setErrorMsg(null);
    try {
      setDeletingId(entryId);
      await deleteTaxiPettyCashEntry(entryId);
      await onStateChanged();
      setConfirmDeleteId(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete entry.');
    } finally {
      setDeletingId(null);
    }
  };

  const ledgerItems: Array<{
    id: string;
    kind: TaxiPettyCashEntryType | 'expense';
    date: string;
    sortKey: string;
    label: string;
    sub: string;
    signedAmount: number;
    deletable: boolean;
  }> = [];

  for (const entry of entries) {
    const signed =
      entry.type === 'topup'
        ? Math.abs(entry.amount)
        : entry.type === 'withdrawal'
        ? -Math.abs(entry.amount)
        : entry.amount;
    ledgerItems.push({
      id: entry.id,
      kind: entry.type,
      date: entry.date,
      sortKey: `${entry.date}T${entry.createdAt}`,
      label: entry.note,
      sub:
        entry.type === 'topup'
          ? 'Manual Top-Up'
          : entry.type === 'withdrawal'
          ? 'Cash Withdrawal'
          : 'Reconciliation Adjustment',
      signedAmount: signed,
      deletable: true,
    });
  }

  for (const exp of expenses) {
    if (exp.status === 'pending' || exp.status === 'rejected') continue;
    if (exp.paymentSource !== 'petty_cash') continue;
    ledgerItems.push({
      id: exp.id,
      kind: 'expense',
      date: exp.date,
      sortKey: `${exp.date}T${exp.createdAt}`,
      label: exp.description,
      sub: `${exp.category}${
        exp.submittedByLabel || exp.submittedBy
          ? ` · by ${exp.submittedByLabel || exp.submittedBy}`
          : ''
      }`,
      signedAmount: -Math.abs(exp.amount || 0),
      deletable: false,
    });
  }

  ledgerItems.sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const visibleItems = ledgerItems.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'topup') return item.kind === 'topup';
    if (filter === 'expense') return item.kind === 'expense';
    return item.kind === 'withdrawal' || item.kind === 'adjustment';
  });

  const statusPillClass = summary.negative
    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
    : summary.lowBalance
    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
    : 'bg-teal-500/15 border-teal-500/35 text-teal-300';

  const statusPillText = summary.negative
    ? `Balance: ${formatPhp(summary.balance)} (Top up needed)`
    : summary.lowBalance
    ? `Balance: ${formatPhp(summary.balance)} (Low)`
    : `Balance: ${formatPhp(summary.balance)}`;

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Wallet className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-semibold text-zinc-100 mr-0.5">Petty Cash Fund</h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums ${statusPillClass}`}
              >
                {statusPillText}
              </span>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setThresholdInput(String(lowThreshold));
                  setIsEditingThreshold((prev) => !prev);
                }}
                title="Change low balance alert threshold"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors tabular-nums"
              >
                <span>Low alert: {formatPhp(lowThreshold)}</span>
                <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 tabular-nums mt-0.5">
              Top-ups are internal transfers (not counted as expenses). Only expenses paid from
              Petty Cash affect Net Profit.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openForm('topup')}
            className="px-3 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-zinc-950 text-xs font-semibold transition-colors inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Top Up</span>
          </button>
          <button
            type="button"
            onClick={() => openForm('withdrawal')}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-200 transition-colors inline-flex items-center gap-1"
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
            <span>Withdraw</span>
          </button>
          <button
            type="button"
            onClick={() => openForm('adjustment')}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-medium text-zinc-300 transition-colors inline-flex items-center gap-1"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Adjust</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-400">
          {errorMsg}
        </p>
      )}

      {isEditingThreshold && (
        <form
          onSubmit={handleSaveThreshold}
          className="p-2.5 rounded-lg bg-zinc-950 border border-teal-500/30 flex flex-wrap items-center gap-2"
        >
          <label htmlFor="taxi-pc-threshold" className="text-xs text-zinc-300 font-medium">
            Low-balance alert threshold (₱):
          </label>
          <input
            id="taxi-pc-threshold"
            type="number"
            min="0"
            step="any"
            value={thresholdInput}
            onChange={(e) => setThresholdInput(e.target.value)}
            className="w-28 px-2.5 py-1 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-teal-500 tabular-nums"
          />
          <button
            type="submit"
            disabled={isSavingThreshold}
            className="px-2.5 py-1 rounded-md bg-teal-500 hover:bg-teal-400 text-zinc-950 text-xs font-semibold disabled:opacity-50"
          >
            {isSavingThreshold ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            disabled={isSavingThreshold}
            onClick={() => setIsEditingThreshold(false)}
            className="px-2 py-1 rounded-md text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
          >
            Cancel
          </button>
        </form>
      )}

      {formMode && (
        <form
          onSubmit={handleSaveEntry}
          className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-xs font-semibold ${
                  formMode === 'topup'
                    ? 'text-teal-300'
                    : formMode === 'withdrawal'
                    ? 'text-amber-300'
                    : 'text-sky-300'
                }`}
              >
                {formMode === 'topup'
                  ? 'Add Petty Cash Top-Up'
                  : formMode === 'withdrawal'
                  ? 'Withdraw from Petty Cash'
                  : 'Reconciliation Adjustment'}
              </span>
              <span className="text-[11px] text-zinc-500">
                {formMode === 'topup'
                  ? 'Internal transfer — increases Petty Cash without affecting Net Profit'
                  : formMode === 'withdrawal'
                  ? 'Returns cash to owner — decreases Petty Cash without affecting Net Profit'
                  : 'Use positive (+50) or negative (-50) to match physical cash count'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setFormMode(null)}
              className="p-1 text-zinc-400 hover:text-zinc-200"
              aria-label="Close petty cash form"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="date"
              required
              aria-label="Petty cash date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-teal-500"
            />
            <input
              type="number"
              step="any"
              required
              aria-label="Petty cash amount in pesos"
              placeholder={
                formMode === 'adjustment'
                  ? 'Signed amount (e.g., -50 or 50)'
                  : formMode === 'withdrawal'
                  ? 'Withdrawal amount (₱)'
                  : 'Top-up amount (₱)'
              }
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-teal-500 tabular-nums"
            />
            <input
              type="text"
              required
              maxLength={200}
              aria-label="Petty cash note"
              placeholder={
                formMode === 'topup'
                  ? 'e.g., Replenishment from boundary'
                  : formMode === 'withdrawal'
                  ? 'e.g., Excess cash returned to owner'
                  : 'e.g., Physical cash count variance'
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-teal-500"
            />
          </div>

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setFormMode(null)}
              className="px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold disabled:opacity-50 ${
                formMode === 'topup'
                  ? 'bg-teal-500 hover:bg-teal-400 text-zinc-950'
                  : formMode === 'withdrawal'
                  ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                  : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              {isSaving
                ? 'Saving...'
                : formMode === 'topup'
                ? 'Save Top-Up'
                : formMode === 'withdrawal'
                ? 'Save Withdrawal'
                : 'Save Adjustment'}
            </button>
          </div>
        </form>
      )}

      {ledgerItems.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All Activity'],
                ['topup', 'Top-Ups'],
                ['expense', 'Petty Cash Expenses'],
                ['other', 'Withdrawals / Adj'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  filter === key
                    ? 'bg-zinc-800 border-zinc-700 text-zinc-100'
                    : 'bg-zinc-950/70 border-zinc-800/80 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-zinc-500 tabular-nums">
            {visibleItems.length} {visibleItems.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
      )}

      {visibleItems.length === 0 ? (
        <div className="text-xs text-zinc-500 py-1">
          {ledgerItems.length === 0
            ? 'No petty cash activity yet. Click Top Up to record your starting fund.'
            : 'No petty cash activity in this filter.'}
        </div>
      ) : (
        <div className="divide-y divide-zinc-800/60 max-h-60 overflow-y-auto">
          {visibleItems.map((item) => {
            const pillClass =
              item.kind === 'topup'
                ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                : item.kind === 'expense'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                : item.kind === 'withdrawal'
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                : 'bg-sky-500/15 text-sky-300 border-sky-500/30';

            const pillText =
              item.kind === 'topup'
                ? 'Top-Up'
                : item.kind === 'expense'
                ? 'Expense'
                : item.kind === 'withdrawal'
                ? 'Withdraw'
                : 'Adjust';

            const isConfirming = confirmDeleteId === item.id;

            return (
              <div
                key={`${item.kind}:${item.id}`}
                className="py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span
                    className={`w-fit px-2 py-0.5 rounded border text-[10px] font-medium shrink-0 ${pillClass}`}
                  >
                    {pillText}
                  </span>
                  <div className="min-w-0">
                    <div className="text-zinc-200 truncate">{item.label}</div>
                    <div className="text-[10px] text-zinc-500 flex items-center gap-1.5">
                      <span className="font-mono">{item.date}</span>
                      <span>· {item.sub}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`font-medium tabular-nums ${
                      item.signedAmount >= 0 ? 'text-teal-300' : 'text-rose-400'
                    }`}
                  >
                    {item.signedAmount >= 0
                      ? `+${formatPhp(item.signedAmount)}`
                      : formatPhp(item.signedAmount)}
                  </span>

                  {item.deletable ? (
                    isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteEntry(item.id)}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px]"
                        >
                          {deletingId === item.id ? '...' : 'Del'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-200"
                          aria-label="Cancel delete petty cash entry"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="p-2 sm:p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                        aria-label={`Delete petty cash entry ${item.label}`}
                        title="Delete entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )
                  ) : (
                    <span
                      className="text-[10px] text-zinc-600 px-1"
                      title="Edit or delete in Maintenance & Expenses below"
                    >
                      Linked
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
