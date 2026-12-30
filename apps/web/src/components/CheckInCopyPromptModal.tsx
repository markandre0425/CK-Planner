import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Lock, LockOpen, Camera, Copy, Check } from 'lucide-react';
import {
  DEFAULT_UNIT_LOCKBOX_PIN,
  GuestSummaryInput,
  computeStayBoothTiming,
  formatGuestBoothInvite,
  formatGuestCheckInSummary,
} from '../utils/bookingSummary.js';

export interface CheckInCopyPromptModalProps {
  isOpen: boolean;
  booking: GuestSummaryInput | null;
  lockboxPin?: string;
  onClose: () => void;
  onCopied?: (label: string) => void;
}

export const CheckInCopyPromptModal: React.FC<CheckInCopyPromptModalProps> = ({
  isOpen,
  booking,
  lockboxPin,
  onClose,
  onCopied,
}) => {
  const [copiedMode, setCopiedMode] = useState<'hidden' | 'included' | 'booth' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCopiedMode(null);
    const prevOverflow = typeof document !== 'undefined' ? document.body.style.overflow : '';
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      if (typeof document !== 'undefined') {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen || !booking) return null;

  const effectiveLockboxPin = lockboxPin?.trim() || DEFAULT_UNIT_LOCKBOX_PIN;
  const timing = computeStayBoothTiming(booking.when, booking.untilWhen);

  const handleCopy = (mode: 'hidden' | 'included' | 'booth') => {
    const text =
      mode === 'booth'
        ? formatGuestBoothInvite({
            ...booking,
            includeLockboxPin: false,
            lockboxPin: effectiveLockboxPin,
          })
        : formatGuestCheckInSummary({
            ...booking,
            includeLockboxPin: mode === 'included',
            lockboxPin: effectiveLockboxPin,
          });
    void navigator.clipboard?.writeText(text);
    setCopiedMode(mode);
    onCopied?.(
      mode === 'included'
        ? 'Copied check-in summary with Lockbox PIN'
        : mode === 'booth'
        ? 'Copied short Stay Booth invite'
        : 'Copied check-in summary (Lockbox PIN hidden)'
    );
    window.setTimeout(() => {
      onClose();
    }, 350);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkin-copy-prompt-title"
        className="w-full sm:max-w-md max-h-[90dvh] flex flex-col bg-[#111113] border border-zinc-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-zinc-800 shrink-0">
          <div className="min-w-0">
            <h2 id="checkin-copy-prompt-title" className="text-sm font-semibold text-zinc-50 truncate">
              Include Lockbox PIN?
            </h2>
            <p className="text-xs text-zinc-400 truncate">
              {booking.who} · {booking.when} → {booking.untilWhen}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close copy prompt"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-3 overflow-y-auto min-h-0">
          <p className="text-xs text-zinc-400 leading-relaxed">
            Hide the physical Lockbox PIN when sending advance downpayment confirmations. Include it on check-in day.
          </p>

          {(booking.boothPin || booking.boothUrl) && (
            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2 text-zinc-200 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Stay Booth Included</span>
                </span>
                {booking.boothPin && (
                  <span className="font-mono text-emerald-300">Booth PIN: {booking.boothPin}</span>
                )}
              </div>
              <div className="text-zinc-400">
                Active until {timing.graceEndLabel} ({timing.remainingLabel})
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => handleCopy('hidden')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {copiedMode === 'hidden' ? (
                  <Check className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Lock className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Hide Lockbox PIN (Advance Confirmation)</span>
              </span>
              <Copy className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => handleCopy('included')}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-xs font-semibold inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                {copiedMode === 'included' ? (
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <LockOpen className="w-4 h-4 text-amber-400" aria-hidden="true" />
                )}
                <span>
                  Include Lockbox PIN (<span className="font-mono text-amber-300">{effectiveLockboxPin}</span>)
                </span>
              </span>
              <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
            </button>

            {(booking.boothUrl || booking.boothPin) && (
              <button
                type="button"
                onClick={() => handleCopy('booth')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-zinc-300 text-xs font-medium inline-flex items-center justify-between gap-2 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  {copiedMode === 'booth' ? (
                    <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <Camera className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                  )}
                  <span>Copy Short Booth-Only Invite</span>
                </span>
                <Copy className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
