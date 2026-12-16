import React, { useRef, useState } from 'react';
import { differenceInCalendarDays, format, parseISO, startOfDay } from 'date-fns';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Gauge,
  Image as ImageIcon,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { TaxiExpense, TaxiExpenseCategory, TaxiSettings } from '../types.js';
import {
  cancelStaffPendingExpense,
  submitStaffTaxiExpense,
  UnauthorizedError,
} from '../api.js';
import { compressReceiptImage } from '../utils/receiptImage.js';
import { formatPhp } from './TaxiCashbondPanel.js';
import { CategoryDropdown, ExpenseCategoryIcon } from './TaxiExpensesPanel.js';

interface QuickIssueChip {
  label: string;
  category: TaxiExpenseCategory;
}

const QUICK_ISSUE_CHIPS: QuickIssueChip[] = [
  { label: 'Brake noise', category: 'Tires & Brakes' },
  { label: 'Tire / vulcanize', category: 'Tires & Brakes' },
  { label: 'AC / electrical', category: 'Maintenance' },
  { label: 'Oil change', category: 'Oil & Fluids' },
  { label: 'Body / lights', category: 'Maintenance' },
];

interface TaxiStaffMaintenancePanelProps {
  expenses: TaxiExpense[];
  latestOdometer?: { date: string; reading: number; deltaKm: number | null } | null;
  settings?: TaxiSettings;
  onStateChanged: () => Promise<void> | void;
  onUnauthorized?: () => void;
}

export const TaxiStaffMaintenancePanel: React.FC<TaxiStaffMaintenancePanelProps> = ({
  expenses,
  latestOdometer = null,
  settings,
  onStateChanged,
  onUnauthorized,
}) => {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [date, setDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [category, setCategory] = useState<TaxiExpenseCategory>('Maintenance');
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pendingExpenses = expenses.filter((item) => item.status === 'pending');
  const recentDecisions = expenses
    .filter((item) => item.status === 'approved' || item.status === 'rejected')
    .sort((a, b) =>
      (b.reviewedAt || b.createdAt || '').localeCompare(a.reviewedAt || a.createdAt || '')
    )
    .slice(0, 10);

  const pmsStatus = (() => {
    if (
      !latestOdometer ||
      !settings ||
      settings.lastPmsOdometer === null ||
      settings.lastPmsOdometer === undefined ||
      !settings.pmsIntervalKm
    ) {
      return null;
    }
    const nextDueKm = settings.lastPmsOdometer + settings.pmsIntervalKm;
    const remainingKm = nextDueKm - latestOdometer.reading;
    if (remainingKm <= 0) {
      return {
        tone: 'overdue' as const,
        label: `PMS overdue by ${Math.abs(remainingKm).toLocaleString('en-PH')} km`,
      };
    }
    if (remainingKm <= 500) {
      return {
        tone: 'soon' as const,
        label: `PMS due in ${remainingKm.toLocaleString('en-PH')} km`,
      };
    }
    return {
      tone: 'ok' as const,
      label: `Next PMS: ${nextDueKm.toLocaleString('en-PH')} km (${remainingKm.toLocaleString('en-PH')} km left)`,
    };
  })();

  const todayStart = startOfDay(new Date());
  const renewalCandidates: Array<{ key: string; label: string; date: string | null }> = settings
    ? [
        { key: 'lto', label: 'LTO', date: settings.ltoExpiry },
        { key: 'franchise', label: 'Franchise', date: settings.franchiseExpiry },
        { key: 'insurance', label: 'Insurance', date: settings.insuranceExpiry },
      ]
    : [];
  const renewalAlerts = renewalCandidates
    .filter((item): item is { key: string; label: string; date: string } => Boolean(item.date))
    .map((item) => ({
      ...item,
      daysLeft: differenceInCalendarDays(parseISO(item.date), todayStart),
    }))
    .filter((item) => item.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const handleQuickChipClick = (chip: QuickIssueChip) => {
    setCategory(chip.category);
    setDescription((prev) => {
      const trimmed = prev.trim();
      const matchesExistingChip = QUICK_ISSUE_CHIPS.some(
        (preset) => preset.label.toLowerCase() === trimmed.toLowerCase()
      );
      if (!trimmed || matchesExistingChip) {
        return chip.label;
      }
      if (trimmed.toLowerCase().includes(chip.label.toLowerCase())) {
        return prev;
      }
      return `${chip.label} — ${trimmed}`;
    });
  };

  const handleReceiptChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    try {
      setIsCompressingPhoto(true);
      const dataUrl = await compressReceiptImage(file);
      setReceiptImage(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process receipt photo.');
    } finally {
      setIsCompressingPhoto(false);
    }
  };

  const handleSubmit = async (formEvent: React.FormEvent) => {
    formEvent.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const parsedAmount = amountInput.trim() === '' ? 0 : Number(amountInput);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setErrorMsg('Amount must be 0 or greater.');
      return;
    }
    if (!date) {
      setErrorMsg('Select a date.');
      return;
    }
    if (!description.trim()) {
      setErrorMsg('Describe the maintenance issue, repair, or expense.');
      return;
    }

    try {
      setIsSubmitting(true);
      await submitStaffTaxiExpense({
        date,
        category,
        amount: parsedAmount,
        description: description.trim(),
        receiptImage,
      });
      await onStateChanged();
      setAmountInput('');
      setDescription('');
      setReceiptImage(null);
      setIsFormOpen(false);
      setSuccessMsg('Submitted for admin review.');
      window.setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelPending = async (expenseId: string) => {
    setErrorMsg(null);
    try {
      setCancellingId(expenseId);
      await cancelStaffPendingExpense(expenseId);
      await onStateChanged();
      setConfirmCancelId(null);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to cancel submission.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="bg-[#111113] border border-zinc-800/80 rounded-xl p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <Wrench className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-sm font-semibold text-zinc-100">
                Report Maintenance / Expense
              </h3>
              {pendingExpenses.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-[11px] font-medium text-amber-300 tabular-nums">
                  <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{pendingExpenses.length} Pending</span>
                </span>
              )}
              {latestOdometer && (
                <span
                  title={`Latest Wednesday coding-day odometer reading (${latestOdometer.date})`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/30 text-[11px] font-medium text-sky-300 tabular-nums"
                >
                  <Gauge className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{latestOdometer.reading.toLocaleString('en-PH')} km</span>
                  <span className="text-sky-400/70 font-normal">
                    {format(parseISO(latestOdometer.date), 'MMM d')}
                  </span>
                </span>
              )}
              {pmsStatus && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                    pmsStatus.tone === 'overdue'
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                      : pmsStatus.tone === 'soon'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  }`}
                >
                  {pmsStatus.tone !== 'ok' && (
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                  )}
                  <span>{pmsStatus.label}</span>
                </span>
              )}
              {renewalAlerts.map((alertItem) => (
                <span
                  key={alertItem.key}
                  title={`${alertItem.label} expiry date: ${alertItem.date}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium tabular-nums ${
                    alertItem.daysLeft < 0
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                  }`}
                >
                  <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {alertItem.daysLeft < 0
                      ? `${alertItem.label} expired ${Math.abs(alertItem.daysLeft)}d ago`
                      : alertItem.daysLeft === 0
                      ? `${alertItem.label} expires today`
                      : `${alertItem.label} due in ${alertItem.daysLeft}d`}
                  </span>
                </span>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500">
              Flag an issue or submit a repair/parts receipt on any day for admin approval.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setIsFormOpen((prev) => !prev);
          }}
          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
        >
          {isFormOpen ? (
            <>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Close</span>
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Report Issue / Expense</span>
            </>
          )}
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs text-rose-400">
          {errorMsg}
        </p>
      )}

      {successMsg && (
        <p role="status" className="text-xs text-emerald-400">
          {successMsg}
        </p>
      )}

      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="p-3 rounded-lg bg-zinc-950 border border-zinc-800 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label htmlFor="staff-maint-date" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Date
              </label>
              <input
                id="staff-maint-date"
                type="date"
                required
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <span className="block text-[11px] font-medium text-zinc-400 mb-1">
                Category
              </span>
              <CategoryDropdown
                value={category}
                onChange={setCategory}
                ariaLabel="Maintenance request category"
              />
            </div>

            <div>
              <label htmlFor="staff-maint-amount" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Amount (₱) <span className="text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                id="staff-maint-amount"
                type="number"
                min="0"
                step="any"
                placeholder="0 if issue report only"
                value={amountInput}
                onChange={(event) => setAmountInput(event.target.value)}
                className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-zinc-500">Quick issue:</span>
              {QUICK_ISSUE_CHIPS.map((chip) => {
                const isActive = description
                  .trim()
                  .toLowerCase()
                  .startsWith(chip.label.toLowerCase());
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleQuickChipClick(chip)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-[#111113] border-zinc-800 hover:border-zinc-700 text-zinc-300 hover:text-zinc-100'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div>
              <label htmlFor="staff-maint-desc" className="block text-[11px] font-medium text-zinc-400 mb-1">
                Description / Shop Note
              </label>
              <input
                id="staff-maint-desc"
                type="text"
                required
                maxLength={200}
                placeholder="e.g., Front right brake pad squeaking, or Vulcanizing at Marcos Hwy"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="min-w-0 w-full px-2.5 py-1.5 rounded-md bg-[#111113] border border-zinc-800 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleReceiptChange}
                className="sr-only"
                aria-label="Attach receipt photo"
              />
              <button
                type="button"
                disabled={isCompressingPhoto || isSubmitting}
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 rounded-md bg-[#111113] hover:bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-300 hover:text-zinc-100 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>
                  {isCompressingPhoto
                    ? 'Compressing photo...'
                    : receiptImage
                    ? 'Change Receipt Photo'
                    : 'Attach Receipt Photo'}
                </span>
              </button>

              {receiptImage && (
                <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-zinc-900 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({ src: receiptImage, title: 'Attached receipt preview' })
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] text-sky-300 hover:text-sky-200"
                  >
                    <img
                      src={receiptImage}
                      alt="Receipt preview"
                      className="w-6 h-6 rounded object-cover border border-zinc-700"
                    />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptImage(null)}
                    aria-label="Remove receipt photo"
                    className="p-0.5 text-zinc-400 hover:text-rose-400"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isCompressingPhoto}
              className="px-3.5 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSubmitting ? 'Submitting...' : 'Submit for Approval'}</span>
            </button>
          </div>
        </form>
      )}

      {pendingExpenses.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
          <div className="text-[11px] font-medium text-zinc-400">
            Your Pending Submissions ({pendingExpenses.length})
          </div>
          <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto">
            {pendingExpenses.map((item) => {
              const isConfirming = confirmCancelId === item.id;
              return (
                <div
                  key={item.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                    <span className="w-fit inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-zinc-300 shrink-0">
                      <ExpenseCategoryIcon category={item.category} className="w-3 h-3 shrink-0" />
                      <span>{item.category}</span>
                    </span>
                    <div className="min-w-0">
                      <div className="text-zinc-200 truncate">{item.description}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                        <span className="font-mono">{item.date}</span>
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 font-medium">
                          Pending Review
                        </span>
                        {item.receiptImage && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                src: item.receiptImage!,
                                title: `${item.date} — ${item.description}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium"
                          >
                            <ImageIcon className="w-3 h-3" aria-hidden="true" />
                            <span>Receipt</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-medium text-amber-300 tabular-nums mr-1">
                      {item.amount > 0 ? formatPhp(item.amount) : 'Issue only'}
                    </span>
                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={cancellingId === item.id}
                          onClick={() => handleCancelPending(item.id)}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px]"
                        >
                          {cancellingId === item.id ? '...' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-200"
                          aria-label="Keep pending submission"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(item.id)}
                        className="p-2 sm:p-1 text-zinc-500 hover:text-rose-400 transition-colors"
                        aria-label={`Cancel pending submission ${item.description}`}
                        title="Cancel pending submission"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {recentDecisions.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
          <div className="text-[11px] font-medium text-zinc-400">
            Recent Decisions ({recentDecisions.length})
          </div>
          <div className="divide-y divide-zinc-800/60 max-h-60 overflow-y-auto">
            {recentDecisions.map((item) => {
              const isRejected = item.status === 'rejected';
              const isAdjusted =
                !isRejected &&
                typeof item.submittedAmount === 'number' &&
                item.submittedAmount !== item.amount;

              return (
                <div
                  key={item.id}
                  className="py-2 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-2">
                    <span className="w-fit inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-medium text-zinc-300 shrink-0">
                      <ExpenseCategoryIcon category={item.category} className="w-3 h-3 shrink-0" />
                      <span>{item.category}</span>
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-zinc-200 truncate">{item.description}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                        <span className="font-mono">{item.date}</span>
                        {isRejected ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-rose-500/15 text-rose-300 font-medium">
                            <XCircle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>Rejected</span>
                          </span>
                        ) : isAdjusted ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 font-medium tabular-nums">
                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>
                              Approved (adjusted from {formatPhp(item.submittedAmount!)})
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 font-medium">
                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                            <span>Approved</span>
                          </span>
                        )}
                        {item.receiptImage && (
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                src: item.receiptImage!,
                                title: `${item.date} — ${item.description}`,
                              })
                            }
                            className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-medium"
                          >
                            <ImageIcon className="w-3 h-3" aria-hidden="true" />
                            <span>Receipt</span>
                          </button>
                        )}
                      </div>
                      {item.reviewNote && (
                        <div className="text-[11px] text-zinc-400 break-words">
                          Admin note: <span className="text-zinc-200">{item.reviewNote}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`font-medium tabular-nums shrink-0 ${
                      isRejected ? 'text-zinc-500 line-through' : 'text-emerald-300'
                    }`}
                  >
                    {item.amount > 0 ? formatPhp(item.amount) : 'Issue only'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Receipt photo preview"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="bg-[#111113] border border-zinc-800 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-zinc-800">
              <span className="text-xs font-medium text-zinc-200 truncate">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close receipt preview"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-3 bg-zinc-950 flex items-center justify-center">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
