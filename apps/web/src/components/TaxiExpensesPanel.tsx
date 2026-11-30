import React, { useState } from 'react';
import { format } from 'date-fns';
import { Plus, Trash2, Wrench, X } from 'lucide-react';
import { TaxiExpense, TaxiExpenseCategory } from '../types.js';
import { createTaxiExpense, deleteTaxiExpense, UnauthorizedError } from '../api.js';
import { formatPhp } from './TaxiCashbondPanel.js';

const EXPENSE_CATEGORIES: TaxiExpenseCategory[] = [
  'Maintenance',
  'Oil & Fluids',
  'Tires & Brakes',
  'Registration / LTO',
  'Fuel',
  'Other',
];

interface TaxiExpensesPanelProps {
  expenses: TaxiExpense[];
  displayMonth: Date;
  onStateChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiExpensesPanel: React.FC<TaxiExpensesPanelProps> = ({
  expenses,
  displayMonth,
  onStateChanged,
  onUnauthorized,
}) => {
  const [scope, setScope] = useState<'month' | 'all'>('month');
  const [isAdding, setIsAdding] = useState(false);
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [category, setCategory] = useState<TaxiExpenseCategory>('Maintenance');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const monthPrefix = format(displayMonth, 'yyyy-MM');
  const monthLabel = format(displayMonth, 'MMM');

  const visibleExpenses =
    scope === 'month'
      ? expenses.filter((item) => item.date.startsWith(monthPrefix))
      : expenses;

  const visibleTotal = visibleExpenses.reduce(
    (sum, item) => sum + Math.max(0, item.amount || 0),
    0
  );

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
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
      });
      await onStateChanged();
      setAmountInput('');
      setDescription('');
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

  const handleDelete = async (expenseId: string) => {
    setErrorMsg(null);
    try {
      setDeletingId(expenseId);
      await deleteTaxiExpense(expenseId);
      await onStateChanged();
      setConfirmDeleteId(null);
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

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <Wrench className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Maintenance & Expenses
            </h3>
            <p className="text-[11px] text-zinc-500 tabular-nums">
              {scope === 'month' ? `${monthLabel} total:` : 'All-time total:'}{' '}
              <span className="text-rose-300 font-medium">{formatPhp(visibleTotal)}</span>
              {' · '}
              {visibleExpenses.length} {visibleExpenses.length === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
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
              onChange={(e) => setDate(e.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
            />
            <select
              aria-label="Expense category"
              value={category}
              onChange={(e) => setCategory(e.target.value as TaxiExpenseCategory)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} className="bg-zinc-950 text-zinc-100">
                  {cat}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0.01"
              step="any"
              required
              aria-label="Expense amount in pesos"
              placeholder="Amount (₱)"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500 tabular-nums"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              maxLength={200}
              aria-label="Expense description"
              placeholder="e.g., Wednesday coding oil change & filter"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-w-0 flex-1 px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium disabled:opacity-50 shrink-0"
            >
              {isSaving ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      {visibleExpenses.length === 0 ? (
        <p className="text-xs text-zinc-500 py-1">
          {scope === 'month'
            ? `No maintenance or expenses logged in ${monthLabel}.`
            : 'No maintenance or expenses logged yet.'}
        </p>
      ) : (
        <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto">
          {visibleExpenses.map((expense) => {
            const isConfirming = confirmDeleteId === expense.id;
            return (
              <div
                key={expense.id}
                className="py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span className="w-fit px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-zinc-300 shrink-0">
                    {expense.category}
                  </span>
                  <div className="min-w-0">
                    <div className="text-zinc-200 truncate">{expense.description}</div>
                    <div className="text-[10px] text-zinc-500 font-mono">{expense.date}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-medium text-rose-400 tabular-nums">
                    -{formatPhp(expense.amount)}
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
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(expense.id)}
                      className="p-2 sm:p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                      aria-label={`Delete expense ${expense.description}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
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
