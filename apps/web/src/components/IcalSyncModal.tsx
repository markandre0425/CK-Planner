import React, { useEffect, useState } from 'react';
import {
  CalendarSync,
  Check,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { BookingPlatform, UnitIcalConfig } from '../types.js';
import {
  addIcalFeed,
  deleteIcalFeed,
  fetchIcalConfig,
  syncIcalFeeds,
  UnauthorizedError,
} from '../api.js';
import { UnitThemeConfig } from '../utils/calendarThemes.js';
import { getPlatformVisualConfig } from '../utils/platformColors.js';
import { PlatformIcon } from './PlatformIcon.js';

interface IcalSyncModalProps {
  isOpen: boolean;
  activeTheme: UnitThemeConfig;
  onClose: () => void;
  onSynced?: (importedCount: number) => void;
  onNotice?: (message: string, level?: 'success' | 'error') => void;
  onUnauthorized?: () => void;
}

const FEED_PLATFORMS: BookingPlatform[] = [
  'Airbnb',
  'Agoda',
  'Booking.com',
  'Direct',
  'Facebook',
  'Walk-in',
];

export const IcalSyncModal: React.FC<IcalSyncModalProps> = ({
  isOpen,
  activeTheme,
  onClose,
  onSynced,
  onNotice,
  onUnauthorized,
}) => {
  const [config, setConfig] = useState<UnitIcalConfig | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [platform, setPlatform] = useState<BookingPlatform>('Airbnb');
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [deletingFeedId, setDeletingFeedId] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);
    setSyncSummary(null);

    fetchIcalConfig()
      .then((loaded) => {
        if (!cancelled) setConfig(loaded);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof UnauthorizedError) {
          onClose();
          onUnauthorized?.();
          return;
        }
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load iCal settings.');
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, onClose, onUnauthorized]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const exportUrl = config
    ? `${window.location.origin}/api/ical/unit-4224.ics?token=${encodeURIComponent(config.exportToken)}`
    : '';

  const handleCopyExportUrl = async () => {
    if (!exportUrl) return;
    try {
      await navigator.clipboard.writeText(exportUrl);
      setCopied(true);
      onNotice?.('Copied Unit 4-224 iCal feed URL.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotice?.('Could not copy URL automatically. Select and copy manually.', 'error');
    }
  };

  const handleAddFeed = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);
    setSyncSummary(null);

    if (!url.trim()) {
      setErrorMessage('Paste an Airbnb, Agoda, or Booking.com .ics URL.');
      return;
    }

    try {
      setIsAdding(true);
      const updated = await addIcalFeed({
        platform,
        label: label.trim() || `${platform} Calendar`,
        url: url.trim(),
      });
      setConfig(updated);
      setLabel('');
      setUrl('');
      onNotice?.(`Added ${platform} iCal feed.`, 'success');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onClose();
        onUnauthorized?.();
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to add iCal feed.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleDeleteFeed = async (feedId: string) => {
    setErrorMessage(null);
    try {
      setDeletingFeedId(feedId);
      const updated = await deleteIcalFeed(feedId);
      setConfig(updated);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onClose();
        onUnauthorized?.();
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to remove feed.');
    } finally {
      setDeletingFeedId(null);
    }
  };

  const handleSyncNow = async () => {
    setErrorMessage(null);
    setSyncSummary(null);
    try {
      setIsSyncing(true);
      const result = await syncIcalFeeds();
      setConfig(result.config);
      const parts = [
        `${result.imported} imported`,
        `${result.skipped} skipped`,
      ];
      if (result.conflicts > 0) {
        parts.push(`${result.conflicts} conflict${result.conflicts === 1 ? '' : 's'}`);
      }
      const summary = `Sync complete: ${parts.join(' · ')}.`;
      setSyncSummary(summary);
      if (result.errors.length > 0) {
        setErrorMessage(result.errors.join(' | '));
      }
      onSynced?.(result.imported);
      onNotice?.(summary, result.errors.length > 0 ? 'error' : 'success');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onClose();
        onUnauthorized?.();
        return;
      }
      setErrorMessage(err instanceof Error ? err.message : 'Failed to sync iCal feeds.');
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ical-sync-modal-title"
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-[var(--unit-surface)] flex items-center justify-between px-4 sm:px-5 py-4 border-b border-[var(--unit-border)]">
          <div className="flex items-center gap-2.5">
            <CalendarSync className="w-4 h-4 text-[var(--unit-accent-text)] shrink-0" aria-hidden="true" />
            <div>
              <h2 id="ical-sync-modal-title" className="text-base font-semibold">
                iCal (.ics) Sync &amp; Export
              </h2>
              <p className="text-xs text-[var(--unit-muted)]">
                Unit 4-224 · Share availability or import Airbnb / Agoda calendars
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close iCal dialog"
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          {syncSummary && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium">
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{syncSummary}</span>
            </div>
          )}

          {/* Export Feed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--unit-muted)]">
                Export Unit 4-224 Calendar (.ics)
              </h3>
              {exportUrl && (
                <a
                  href={exportUrl}
                  download="ck-unit-4-224.ics"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--unit-accent-text)] hover:opacity-80"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download .ics</span>
                </a>
              )}
            </div>
            <p className="text-xs text-[var(--unit-muted)]">
              Paste this private link into Airbnb, Agoda, Booking.com, or Google Calendar to block booked nights automatically.
            </p>

            {isLoading && !config ? (
              <div className="h-10 rounded-lg bg-[var(--unit-surface-muted)] animate-pulse" />
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="Unit 4-224 iCal export URL"
                  value={exportUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs font-mono text-[var(--unit-fg)]"
                />
                <button
                  type="button"
                  onClick={handleCopyExportUrl}
                  disabled={!exportUrl}
                  className="px-3 py-2 rounded-lg bg-[var(--unit-accent)] text-white hover:opacity-90 text-xs font-medium inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Import Feeds */}
          <div className="space-y-3 pt-4 border-t border-[var(--unit-border)]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--unit-muted)]">
                Import External iCal Feeds
              </h3>
              <button
                type="button"
                onClick={handleSyncNow}
                disabled={isSyncing || !config || config.feeds.length === 0}
                className="px-3 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] hover:bg-[var(--unit-surface-muted)] text-xs font-medium text-[var(--unit-fg)] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            </div>

            {config && config.feeds.length > 0 ? (
              <div className="space-y-2">
                {config.feeds.map((feed) => {
                  const pConfig = getPlatformVisualConfig(feed.platform, activeTheme.isLight);
                  return (
                    <div
                      key={feed.id}
                      className="p-3 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-bg)] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${pConfig.badgeBg} ${pConfig.badgeText} border ${pConfig.borderAccent}`}
                          >
                            <PlatformIcon platform={feed.platform} className="w-3 h-3 shrink-0" />
                            {feed.platform}
                          </span>
                          <span className="text-xs font-semibold text-[var(--unit-fg)] truncate">
                            {feed.label}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[var(--unit-muted)] truncate">
                          {feed.url}
                        </div>
                        {feed.lastSyncedAt && (
                          <div className="text-[11px] text-[var(--unit-muted)]">
                            Last synced {new Date(feed.lastSyncedAt).toLocaleString()} ·{' '}
                            {feed.lastImportedCount ?? 0} imported, {feed.lastSkippedCount ?? 0} skipped
                          </div>
                        )}
                        {feed.lastError && (
                          <div className="text-[11px] text-rose-400">{feed.lastError}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={deletingFeedId === feed.id}
                        onClick={() => handleDeleteFeed(feed.id)}
                        aria-label={`Remove ${feed.label}`}
                        className="p-1.5 rounded-lg text-[var(--unit-muted)] hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[var(--unit-muted)]">
                No external feeds connected yet. Add an Airbnb, Agoda, or Booking.com iCal link below to import upcoming stays without double-booking.
              </p>
            )}

            {/* Add Feed Form */}
            <form
              onSubmit={handleAddFeed}
              className="p-3 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface-muted)] space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  aria-label="Feed platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as BookingPlatform)}
                  className="px-3 py-2 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs text-[var(--unit-fg)]"
                >
                  {FEED_PLATFORMS.map((p) => (
                    <option
                      key={p}
                      value={p}
                      className={activeTheme.isLight ? 'bg-white text-stone-900' : 'bg-zinc-950 text-zinc-100'}
                    >
                      {p}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  aria-label="iCal feed label"
                  placeholder="Label (e.g., Airbnb Unit 4-224)"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs text-[var(--unit-fg)] placeholder-[var(--unit-muted)]"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  required
                  aria-label="iCal feed URL"
                  placeholder="https://www.airbnb.com/calendar/ical/..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[var(--unit-bg)] border border-[var(--unit-border)] text-xs text-[var(--unit-fg)] placeholder-[var(--unit-muted)]"
                />
                <button
                  type="submit"
                  disabled={isAdding}
                  className="px-3.5 py-2 rounded-lg bg-[var(--unit-accent)] text-white hover:opacity-90 text-xs font-medium inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isAdding ? 'Adding...' : 'Add Feed'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
