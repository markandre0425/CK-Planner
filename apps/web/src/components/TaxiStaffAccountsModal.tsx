import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format, parseISO } from 'date-fns';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { TaxiDriver, TaxiStaffAccount } from '../types.js';
import {
  createTaxiStaffAccount,
  deleteTaxiStaffAccount,
  fetchTaxiStaffAccounts,
  UnauthorizedError,
  updateTaxiStaffAccount,
} from '../api.js';
import { getDriverColor } from '../utils/taxiDriverColors.js';

interface TaxiStaffAccountsModalProps {
  isOpen: boolean;
  drivers: TaxiDriver[];
  onClose: () => void;
  onUnauthorized?: () => void;
}

interface StaffDriverScopeDropdownProps {
  drivers: TaxiDriver[];
  value: string | null;
  disabled?: boolean;
  compact?: boolean;
  ariaLabel: string;
  onChange: (driverId: string | null) => void;
}

const StaffDriverScopeDropdown: React.FC<StaffDriverScopeDropdownProps> = ({
  drivers,
  value,
  disabled = false,
  compact = false,
  ariaLabel,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape, true);
    };
  }, [open]);

  const selectedDriver = value ? drivers.find((d) => d.id === value) ?? null : null;
  const selectedTheme = selectedDriver ? getDriverColor(selectedDriver.id, drivers) : null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-left transition-colors disabled:opacity-50 ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs sm:text-sm'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selectedDriver && selectedTheme ? (
            <>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${selectedTheme.dot}`}
                aria-hidden="true"
              />
              <span className="text-zinc-100 truncate">{selectedDriver.name}</span>
            </>
          ) : value ? (
            <span className="text-amber-300 truncate">Removed driver</span>
          ) : (
            <span className="text-zinc-300 truncate">All Drivers (Shared)</span>
          )}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-lg bg-zinc-950 border border-zinc-800 shadow-xl py-1 max-h-52 overflow-y-auto"
        >
          <button
            type="button"
            role="option"
            aria-selected={value === null}
            onClick={() => {
              onChange(null);
              setOpen(false);
            }}
            className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
              value === null
                ? 'bg-zinc-800/80 text-zinc-50 font-medium'
                : 'text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            <span className="truncate">All Drivers (Shared / Relief)</span>
            {value === null && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          </button>

          {drivers.map((driver) => {
            const theme = getDriverColor(driver.id, drivers);
            const isSelected = value === driver.id;
            return (
              <button
                key={driver.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(driver.id);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                  isSelected
                    ? 'bg-zinc-800/80 text-zinc-50 font-medium'
                    : 'text-zinc-300 hover:bg-zinc-900'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${theme.dot}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{driver.name}</span>
                </span>
                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

function formatLastLogin(iso: string | null): string {
  if (!iso) return 'Never logged in';
  try {
    return `Last login ${format(parseISO(iso), 'MMM d, h:mm a')}`;
  } catch {
    return 'Logged in previously';
  }
}

export const TaxiStaffAccountsModal: React.FC<TaxiStaffAccountsModalProps> = ({
  isOpen,
  drivers,
  onClose,
  onUnauthorized,
}) => {
  const [accounts, setAccounts] = useState<TaxiStaffAccount[]>([]);
  const [envFallbackCount, setEnvFallbackCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newDriverId, setNewDriverId] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [resettingAccountId, setResettingAccountId] = useState<string | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const loadAccounts = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await fetchTaxiStaffAccounts();
      setAccounts(data.accounts);
      setEnvFallbackCount(data.envFallbackCount);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load staff accounts.');
    } finally {
      setIsLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    if (!isOpen) return;
    void loadAccounts();
  }, [isOpen, loadAccounts]);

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
      if (pressedOutside && isOutsideDialog(event)) {
        dialogElement.close();
      }
    };

    dialogElement.addEventListener('pointerdown', handlePointerDown);
    dialogElement.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialogElement.removeEventListener('pointerdown', handlePointerDown);
      dialogElement.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const activeCount = accounts.filter((a) => a.active).length;

  const handleCreateAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const trimmedUsername = newUsername.trim();
    if (!trimmedUsername) {
      setError('Enter a username for the staff login.');
      return;
    }
    if (newPassword.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }

    try {
      setIsCreating(true);
      const created = await createTaxiStaffAccount({
        username: trimmedUsername,
        password: newPassword,
        driverId: newDriverId,
      });
      setAccounts((prev) => [...prev, created]);
      setNewUsername('');
      setNewPassword('');
      setNewDriverId(null);
      setIsAddFormOpen(false);
      setStatusMessage(`Created staff login "${created.username}".`);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to create staff login.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleActive = async (account: TaxiStaffAccount) => {
    setError(null);
    setStatusMessage(null);
    try {
      setBusyAccountId(account.id);
      const updated = await updateTaxiStaffAccount(account.id, { active: !account.active });
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setStatusMessage(
        updated.active
          ? `Re-enabled "${updated.username}".`
          : `Disabled "${updated.username}" and signed out active sessions.`
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to update account status.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleChangeDriverScope = async (account: TaxiStaffAccount, driverId: string | null) => {
    if (account.driverId === driverId) return;
    setError(null);
    setStatusMessage(null);
    try {
      setBusyAccountId(account.id);
      const updated = await updateTaxiStaffAccount(account.id, { driverId });
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      const driverName = driverId
        ? drivers.find((d) => d.id === driverId)?.name ?? 'selected driver'
        : 'All Drivers';
      setStatusMessage(`Updated "${updated.username}" scope to ${driverName}.`);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to update driver scope.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleResetPassword = async (account: TaxiStaffAccount) => {
    setError(null);
    setStatusMessage(null);
    if (resetPasswordInput.length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }
    try {
      setBusyAccountId(account.id);
      const updated = await updateTaxiStaffAccount(account.id, {
        password: resetPasswordInput,
      });
      setAccounts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setResettingAccountId(null);
      setResetPasswordInput('');
      setShowResetPassword(false);
      setStatusMessage(
        `Reset password for "${updated.username}" and signed out active sessions.`
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleDeleteAccount = async (account: TaxiStaffAccount) => {
    setError(null);
    setStatusMessage(null);
    try {
      setBusyAccountId(account.id);
      await deleteTaxiStaffAccount(account.id);
      setAccounts((prev) => prev.filter((a) => a.id !== account.id));
      setConfirmDeleteId(null);
      setStatusMessage(`Deleted staff login "${account.username}".`);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        onUnauthorized?.();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to delete staff login.');
    } finally {
      setBusyAccountId(null);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="staff-accounts-modal-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={onClose}
      className="w-full sm:max-w-xl max-h-[92dvh] sm:max-h-[85dvh] bg-[#111113] border border-zinc-800 rounded-t-2xl sm:rounded-xl shadow-2xl p-0 text-zinc-100 m-auto mb-0 sm:mb-auto overflow-hidden"
    >
      <div className="flex flex-col max-h-[92dvh] sm:max-h-[85dvh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <h2
                id="staff-accounts-modal-title"
                className="text-base font-semibold text-zinc-50 tracking-tight"
              >
                Staff Accounts
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] font-medium text-zinc-300 tabular-nums">
                {activeCount}/{accounts.length} active
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1">
              Add, reset, driver-scope, or revoke driver logins without Vercel redeploys.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close staff accounts manager"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              {error}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-2"
            >
              <span>{statusMessage}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                aria-label="Dismiss status message"
                className="text-emerald-300/70 hover:text-emerald-200"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Add Login Toggle / Form */}
          {!isAddFormOpen ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setIsAddFormOpen(true);
              }}
              className="w-full py-2.5 px-3 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Staff Login</span>
            </button>
          ) : (
            <form
              onSubmit={handleCreateAccount}
              className="p-3.5 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">New Staff Login</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddFormOpen(false);
                    setError(null);
                  }}
                  className="text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="new-staff-username"
                    className="block text-[11px] font-medium text-zinc-400"
                  >
                    Username
                  </label>
                  <input
                    id="new-staff-username"
                    type="text"
                    autoComplete="off"
                    placeholder="e.g. driver_juan"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 focus:border-emerald-500/60 focus:outline-none text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="new-staff-password"
                    className="block text-[11px] font-medium text-zinc-400"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="new-staff-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Min 4 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full pl-3 pr-9 py-2 rounded-lg bg-zinc-900 border border-zinc-800 focus:border-emerald-500/60 focus:outline-none text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-medium text-zinc-400">
                  Driver Scope (Privacy)
                </span>
                <StaffDriverScopeDropdown
                  drivers={drivers}
                  value={newDriverId}
                  ariaLabel="Select driver scope for new staff login"
                  onChange={setNewDriverId}
                />
                <p className="text-[11px] text-zinc-500">
                  Restricting to one driver hides other drivers&apos; cashbonds and auto-tags their Wednesday notes &amp; maintenance requests.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddFormOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  {isCreating ? 'Creating...' : 'Create Login'}
                </button>
              </div>
            </form>
          )}

          {/* Account List */}
          {isLoading ? (
            <div className="space-y-2.5">
              <div className="h-20 rounded-xl bg-zinc-900/60 border border-zinc-800/60 animate-pulse" />
              <div className="h-20 rounded-xl bg-zinc-900/60 border border-zinc-800/60 animate-pulse" />
            </div>
          ) : accounts.length === 0 ? (
            <div className="p-6 rounded-xl bg-zinc-950/60 border border-dashed border-zinc-800 text-center space-y-1.5">
              <p className="text-sm font-medium text-zinc-300">No in-app staff logins yet</p>
              <p className="text-xs text-zinc-500">
                Create a driver login above to manage passwords and access directly from your phone.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {accounts.map((account) => {
                const isBusy = busyAccountId === account.id;
                const isResetting = resettingAccountId === account.id;
                const isConfirmingDelete = confirmDeleteId === account.id;

                return (
                  <div
                    key={account.id}
                    className={`p-3.5 rounded-xl border transition-colors space-y-3 ${
                      account.active
                        ? 'bg-zinc-950/70 border-zinc-800/90'
                        : 'bg-zinc-950/40 border-zinc-800/50 opacity-80'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-zinc-100 truncate">
                            {account.username}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${
                              account.active
                                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                            }`}
                          >
                            {account.active ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500">
                          {formatLastLogin(account.lastLoginAt)}
                        </p>
                      </div>

                      <div className="w-full sm:w-48 shrink-0">
                        <StaffDriverScopeDropdown
                          drivers={drivers}
                          value={account.driverId}
                          disabled={isBusy}
                          compact
                          ariaLabel={`Driver scope for ${account.username}`}
                          onChange={(nextDriverId) =>
                            void handleChangeDriverScope(account, nextDriverId)
                          }
                        />
                      </div>
                    </div>

                    {/* Inline Reset Password Drawer */}
                    {isResetting && (
                      <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-zinc-800 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-zinc-300">
                            New password for <span className="font-mono">{account.username}</span>
                          </span>
                          <span className="text-[10px] text-amber-300/90">
                            Signs out active devices
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <input
                              type={showResetPassword ? 'text' : 'password'}
                              autoFocus
                              autoComplete="new-password"
                              aria-label={`New password for ${account.username}`}
                              placeholder="Enter new password (min 4 chars)"
                              value={resetPasswordInput}
                              onChange={(e) => setResetPasswordInput(e.target.value)}
                              className="w-full pl-2.5 pr-8 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 focus:border-emerald-500/60 focus:outline-none text-xs text-zinc-100 placeholder:text-zinc-600"
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPassword((prev) => !prev)}
                              aria-label={showResetPassword ? 'Hide new password' : 'Show new password'}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200"
                            >
                              {showResetPassword ? (
                                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleResetPassword(account)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold disabled:opacity-50 shrink-0"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setResettingAccountId(null);
                              setResetPasswordInput('');
                              setShowResetPassword(false);
                            }}
                            className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200 shrink-0"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-800/60">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            if (isResetting) {
                              setResettingAccountId(null);
                              setResetPasswordInput('');
                            } else {
                              setResettingAccountId(account.id);
                              setResetPasswordInput('');
                              setShowResetPassword(false);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                          <span>Reset Password</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(account)}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 ${
                            account.active
                              ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-200'
                              : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                          }`}
                        >
                          {account.active ? (
                            <>
                              <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Disable</span>
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Re-enable</span>
                            </>
                          )}
                        </button>
                      </div>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteAccount(account)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Delete ${account.username}`}
                          onClick={() => {
                            setResettingAccountId(null);
                            setConfirmDeleteId(account.id);
                          }}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors disabled:opacity-50"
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

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-zinc-800/80 bg-zinc-950/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
            <span>Admin login stays in Vercel env vars for lockout safety.</span>
          </span>
          {envFallbackCount > 0 && (
            <span className="text-zinc-500 tabular-nums">
              +{envFallbackCount} env fallback {envFallbackCount === 1 ? 'login' : 'logins'}
            </span>
          )}
        </div>
      </div>
    </dialog>
  );
};
