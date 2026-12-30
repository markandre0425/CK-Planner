import { useState, useEffect, useCallback, useRef } from 'react';
import { format, startOfMonth } from 'date-fns';
import { Plus, Calendar, ListFilter, RefreshCw, LogOut, Building2, Car, FileText, ExternalLink, CheckCircle2, AlertCircle, X, CalendarSync, Download, Sparkles, Wifi } from 'lucide-react';
import { BookingRecord, CreateBookingPayload } from './types.js';
import {
  fetchAllBookings,
  fetchSession,
  fetchUnitPreferences,
  logoutAdmin,
  saveUnitPreferences,
  SessionRole,
  UnauthorizedError,
} from './api.js';
import { BookingModal } from './components/BookingModal.js';
import { PlannerTimeline } from './components/PlannerTimeline.js';
import { BookingsTable } from './components/BookingsTable.js';
import { StatCards } from './components/StatCards.js';
import { LoginScreen } from './components/LoginScreen.js';
import { TaxiPlanner } from './components/TaxiPlanner.js';
import { TaxiAddDriverModal } from './components/TaxiAddDriverModal.js';
import { IcalSyncModal } from './components/IcalSyncModal.js';
import { WifiQrModal, DEFAULT_WIFI_SSID, UNIT_WIFI_PASSWORD } from './components/WifiQrModal.js';
import { DEFAULT_UNIT_LOCKBOX_PIN } from './utils/bookingSummary.js';
import { AdminAiDrawer } from './components/AdminAiDrawer.js';
import { ThemePicker } from './components/ThemePicker.js';
import { FontPicker } from './components/FontPicker.js';
import { UnitRatesPopover } from './components/UnitRatesPopover.js';
import {
  CALENDAR_THEME_OPTIONS,
  CalendarArtMode,
  CalendarThemeSelection,
  loadSavedCalendarArtMode,
  loadSavedCalendarTheme,
  resolveCalendarTheme,
  saveCalendarArtMode,
  saveCalendarTheme,
} from './utils/calendarThemes.js';
import {
  CalendarFontSelection,
  loadSavedCalendarFont,
  resolveCalendarFont,
  saveCalendarFont,
} from './utils/calendarFonts.js';
import { downloadUnitMonthlyCsv } from './utils/exportUnitCsv.js';
import salaBg from './assets/backgrounds/sala.webp';
import logoImg from './assets/icons/logo.webp';
import logoHorizontalColor from './assets/icons/ck-horizontal-color.svg';
import logoHorizontalDark from './assets/icons/ck-horizontal-on-dark.svg';

type ActivePlanner = 'unit' | 'taxi';

export function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>(
    'checking'
  );
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<SessionRole | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(true);
  const [fetchErrorMessage, setFetchErrorMessage] = useState<string | null>(null);
  const [displayMonth, setDisplayMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [prefillCheckInDate, setPrefillCheckInDate] = useState<string | undefined>(undefined);
  const [prefillCheckOutDate, setPrefillCheckOutDate] = useState<string | undefined>(undefined);
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [prefillBookingDraft, setPrefillBookingDraft] = useState<Partial<CreateBookingPayload> | null>(null);
  const [isIcalModalOpen, setIsIcalModalOpen] = useState(false);
  const [isWifiModalOpen, setIsWifiModalOpen] = useState(false);
  const [isOpsAiOpen, setIsOpsAiOpen] = useState(false);
  const [activeViewTab, setActiveViewTab] = useState<'timeline' | 'table' | 'generator'>('timeline');
  const [hasMountedGenerator, setHasMountedGenerator] = useState(false);
  const [tableStatusFilter, setTableStatusFilter] = useState<string>('all');
  const [generatorUrl, setGeneratorUrl] = useState<string>('/generator/');
  const generatorIframeRef = useRef<HTMLIFrameElement | null>(null);
  const generatorReadyRef = useRef(false);
  const pendingGeneratorBookingRef = useRef<BookingRecord | null>(null);
  const [activePlanner, setActivePlanner] = useState<ActivePlanner>(() =>
    window.location.hash === '#taxi' ? 'taxi' : 'unit'
  );
  const [taxiRefreshKey, setTaxiRefreshKey] = useState(0);
  const [isLoadingTaxi, setIsLoadingTaxi] = useState(false);
  const [isAddDriverModalOpen, setIsAddDriverModalOpen] = useState(false);
  const [unitThemeSelection, setUnitThemeSelection] = useState<CalendarThemeSelection>(() =>
    loadSavedCalendarTheme()
  );
  const [unitFontSelection, setUnitFontSelection] = useState<CalendarFontSelection>(() =>
    loadSavedCalendarFont()
  );
  const [unitArtMode, setUnitArtMode] = useState<CalendarArtMode>(() =>
    loadSavedCalendarArtMode()
  );
  const [unitExportPromoText, setUnitExportPromoText] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ck_unit_export_promo_text') || '';
    } catch {
      return '';
    }
  });
  const [unitWeekdayRate, setUnitWeekdayRate] = useState<number>(() => {
    try {
      const rawRates = window.localStorage.getItem('ck_generator_rates_v1');
      if (rawRates) {
        const parsedRates = JSON.parse(rawRates) as { weekdayRate?: number };
        if (typeof parsedRates.weekdayRate === 'number' && parsedRates.weekdayRate > 0) {
          return parsedRates.weekdayRate;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 1500;
  });
  const [unitWeekendRate, setUnitWeekendRate] = useState<number>(() => {
    try {
      const rawRates = window.localStorage.getItem('ck_generator_rates_v1');
      if (rawRates) {
        const parsedRates = JSON.parse(rawRates) as { weekendRate?: number };
        if (typeof parsedRates.weekendRate === 'number' && parsedRates.weekendRate > 0) {
          return parsedRates.weekendRate;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return 1800;
  });
  const [unitWifiSsid, setUnitWifiSsid] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ck_unit_wifi_ssid_v1') || DEFAULT_WIFI_SSID;
    } catch {
      return DEFAULT_WIFI_SSID;
    }
  });
  const [unitWifiPassword, setUnitWifiPassword] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ck_unit_wifi_password_v1') || UNIT_WIFI_PASSWORD;
    } catch {
      return UNIT_WIFI_PASSWORD;
    }
  });
  const [unitLockboxPin, setUnitLockboxPin] = useState<string>(() => {
    try {
      return window.localStorage.getItem('ck_unit_lockbox_pin_v1') || DEFAULT_UNIT_LOCKBOX_PIN;
    } catch {
      return DEFAULT_UNIT_LOCKBOX_PIN;
    }
  });
  const promoSaveTimerRef = useRef<number | null>(null);
  const [toast, setToast] = useState<{ level: 'success' | 'error'; message: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, level: 'success' | 'error' = 'success') => {
    setToast({ level, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, level === 'error' ? 4500 : 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      if (userRole === 'viewer') {
        setActivePlanner('taxi');
        return;
      }
      setActivePlanner(window.location.hash === '#taxi' ? 'taxi' : 'unit');
    };
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [userRole]);

  const switchPlanner = (nextPlanner: ActivePlanner) => {
    if (userRole !== 'admin' && nextPlanner === 'unit') {
      return;
    }
    setActivePlanner(nextPlanner);
    const targetHash = nextPlanner === 'taxi' ? '#taxi' : '#unit';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  const handleUnauthorized = useCallback(() => {
    setAuthStatus('unauthenticated');
    setAdminUsername(null);
    setUserRole(null);
    setBookings([]);
    setIsModalOpen(false);
    setIsAddDriverModalOpen(false);
  }, []);

  const loadAllBookings = useCallback(async () => {
    try {
      setIsLoadingBookings(true);
      setFetchErrorMessage(null);
      const retrievedBookings = await fetchAllBookings();
      setBookings(retrievedBookings);
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        handleUnauthorized();
        return;
      }
      console.error('Failed to load bookings:', error);
      setFetchErrorMessage(
        error instanceof Error ? error.message : 'Failed to connect to planner server.'
      );
    } finally {
      setIsLoadingBookings(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    let cancelled = false;
    fetchSession()
      .then((session) => {
        if (cancelled) return;
        if (session.authenticated) {
          const role: SessionRole = session.role || 'admin';
          setAdminUsername(session.username || 'admin');
          setUserRole(role);
          if (role === 'viewer') {
            setActivePlanner('taxi');
          }
          setAuthStatus('authenticated');
        } else {
          setUserRole(null);
          setAuthStatus('unauthenticated');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to verify session:', err);
        setUserRole(null);
        setAuthStatus('unauthenticated');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated' || userRole !== 'admin') return;
    loadAllBookings();

    let cancelled = false;
    fetchUnitPreferences()
      .then((prefs) => {
        if (cancelled) return;
        if (CALENDAR_THEME_OPTIONS.some((opt) => opt.value === prefs.theme)) {
          const syncedTheme = prefs.theme as CalendarThemeSelection;
          setUnitThemeSelection(syncedTheme);
          saveCalendarTheme(syncedTheme);
        }
        if (prefs.font) {
          const syncedFont = prefs.font as CalendarFontSelection;
          setUnitFontSelection(syncedFont);
          saveCalendarFont(syncedFont);
        }
        const syncedArtMode: CalendarArtMode = prefs.artMode === 'full' ? 'full' : 'watermark';
        setUnitArtMode(syncedArtMode);
        saveCalendarArtMode(syncedArtMode);
        const syncedPromo = typeof prefs.exportPromoText === 'string' ? prefs.exportPromoText : '';
        setUnitExportPromoText(syncedPromo);
        try {
          window.localStorage.setItem('ck_unit_export_promo_text', syncedPromo);
        } catch {
          // Ignore storage errors
        }
        if (typeof prefs.weekdayRate === 'number' && prefs.weekdayRate > 0) {
          setUnitWeekdayRate(prefs.weekdayRate);
        }
        if (typeof prefs.weekendRate === 'number' && prefs.weekendRate > 0) {
          setUnitWeekendRate(prefs.weekendRate);
        }
        if (typeof prefs.wifiSsid === 'string' && prefs.wifiSsid.trim().length > 0) {
          const syncedSsid = prefs.wifiSsid.trim();
          setUnitWifiSsid(syncedSsid);
          try {
            window.localStorage.setItem('ck_unit_wifi_ssid_v1', syncedSsid);
          } catch {
            // Ignore storage errors
          }
        }
        if (typeof prefs.wifiPassword === 'string' && prefs.wifiPassword.trim().length > 0) {
          const syncedPwd = prefs.wifiPassword.trim();
          setUnitWifiPassword(syncedPwd);
          try {
            window.localStorage.setItem('ck_unit_wifi_password_v1', syncedPwd);
          } catch {
            // Ignore storage errors
          }
        }
        if (typeof prefs.lockboxPin === 'string' && prefs.lockboxPin.trim().length > 0) {
          const syncedLockbox = prefs.lockboxPin.trim();
          setUnitLockboxPin(syncedLockbox);
          try {
            window.localStorage.setItem('ck_unit_lockbox_pin_v1', syncedLockbox);
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => {
        // Keep localStorage values silently if offline or unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [authStatus, userRole, loadAllBookings]);

  const syncThemeToGenerator = useCallback(() => {
    const iframeWindow = generatorIframeRef.current?.contentWindow;
    if (!iframeWindow) return;
    const resolvedTheme = resolveCalendarTheme(unitThemeSelection, displayMonth);
    const resolvedFont = resolveCalendarFont(unitFontSelection, resolvedTheme);
    iframeWindow.postMessage(
      {
        type: 'ck-theme-sync',
        theme: {
          ...resolvedTheme.palette,
          isLight: resolvedTheme.isLight,
          id: resolvedTheme.id,
          fontId: resolvedFont.id,
          fontFamily: resolvedFont.canvasFamily,
        },
      },
      window.location.origin
    );
  }, [unitThemeSelection, unitFontSelection, displayMonth]);

  const syncWifiToGenerator = useCallback(() => {
    const iframeWindow = generatorIframeRef.current?.contentWindow;
    if (!iframeWindow) return;
    iframeWindow.postMessage(
      {
        type: 'ck-wifi-sync',
        wifiSsid: unitWifiSsid,
        wifiPassword: unitWifiPassword,
      },
      window.location.origin
    );
  }, [unitWifiSsid, unitWifiPassword]);

  useEffect(() => {
    if (!hasMountedGenerator) return;
    syncThemeToGenerator();
  }, [hasMountedGenerator, syncThemeToGenerator]);

  useEffect(() => {
    if (!hasMountedGenerator) return;
    syncWifiToGenerator();
  }, [hasMountedGenerator, syncWifiToGenerator]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'ck-booking-created' || event.data.type === 'ck-booking-updated') {
        loadAllBookings();
      } else if (event.data.type === 'ck-rates-updated') {
        if (typeof event.data.weekdayRate === 'number' && event.data.weekdayRate > 0) {
          setUnitWeekdayRate(event.data.weekdayRate);
        }
        if (typeof event.data.weekendRate === 'number' && event.data.weekendRate > 0) {
          setUnitWeekendRate(event.data.weekendRate);
        }
      } else if (event.data.type === 'ck-generator-ready') {
        generatorReadyRef.current = true;
        syncThemeToGenerator();
        syncWifiToGenerator();
        const pendingBooking = pendingGeneratorBookingRef.current;
        if (pendingBooking && generatorIframeRef.current?.contentWindow) {
          generatorIframeRef.current.contentWindow.postMessage(
            { type: 'ck-load-booking', booking: pendingBooking },
            window.location.origin
          );
          pendingGeneratorBookingRef.current = null;
        }
      } else if (
        event.data.type === 'ck-toast' &&
        typeof event.data.message === 'string' &&
        event.data.message.trim().length > 0
      ) {
        const level = event.data.level === 'error' ? 'error' : 'success';
        showToast(event.data.message.trim(), level);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadAllBookings, showToast, syncThemeToGenerator, syncWifiToGenerator]);

  const handleLogout = async () => {
    await logoutAdmin();
    handleUnauthorized();
  };

  const openModalWithDate = (isoDate?: string, isoCheckOut?: string) => {
    setEditingBooking(null);
    setPrefillBookingDraft(null);
    setPrefillCheckInDate(isoDate);
    setPrefillCheckOutDate(isoCheckOut);
    setIsModalOpen(true);
  };

  const openModalWithPrefillDraft = (draft: Partial<CreateBookingPayload>) => {
    setEditingBooking(null);
    setPrefillCheckInDate(undefined);
    setPrefillCheckOutDate(undefined);
    setPrefillBookingDraft(draft);
    if (activePlanner !== 'unit') {
      switchPlanner('unit');
    }
    setIsModalOpen(true);
  };

  const openModalToEdit = (booking: BookingRecord) => {
    setPrefillCheckInDate(undefined);
    setPrefillCheckOutDate(undefined);
    setPrefillBookingDraft(null);
    setEditingBooking(booking);
    setIsModalOpen(true);
  };

  const openInGenerator = (booking?: BookingRecord) => {
    setHasMountedGenerator(true);
    if (booking) {
      const params = new URLSearchParams({
        bookingId: booking.id,
        guest: booking.who,
        checkin: booking.when,
        checkout: booking.untilWhen,
        platform: booking.where || 'Facebook',
        status: booking.status || 'confirmed',
        doc: 'receipt',
      });
      if (booking.amount && booking.amount > 0) params.set('amount', String(booking.amount));
      if (booking.dp && booking.dp > 0) params.set('dp', String(booking.dp));
      if (booking.notes) params.set('notes', booking.notes);
      if (booking.boothPin) params.set('boothPin', booking.boothPin);
      if (booking.boothUrl) params.set('boothUrl', booking.boothUrl);
      setGeneratorUrl(`/generator/?${params.toString()}`);
      if (generatorReadyRef.current && generatorIframeRef.current?.contentWindow) {
        generatorIframeRef.current.contentWindow.postMessage(
          { type: 'ck-load-booking', booking },
          window.location.origin
        );
      } else {
        pendingGeneratorBookingRef.current = booking;
      }
    } else {
      setGeneratorUrl('/generator/');
      pendingGeneratorBookingRef.current = null;
    }
    setActiveViewTab('generator');
  };

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-[#09090b] text-zinc-400 flex items-center justify-center text-sm">
        Checking session...
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LoginScreen
        onLoggedIn={(username, role) => {
          setAdminUsername(username);
          setUserRole(role);
          if (role === 'viewer') {
            setActivePlanner('taxi');
          }
          setAuthStatus('authenticated');
        }}
      />
    );
  }

  const isAdmin = userRole === 'admin';
  const resolvedPlanner: ActivePlanner = isAdmin ? activePlanner : 'taxi';
  const isUnitView = resolvedPlanner === 'unit';
  const activeUnitTheme = resolveCalendarTheme(unitThemeSelection, displayMonth);
  const activeUnitFont = resolveCalendarFont(unitFontSelection, activeUnitTheme);
  const showAmbientSala = !isUnitView || activeUnitTheme.id === 'obsidian';

  const handleUnitThemeChange = (next: CalendarThemeSelection) => {
    setUnitThemeSelection(next);
    saveCalendarTheme(next);
    saveUnitPreferences({ theme: next }).catch(() => {});
  };

  const handleUnitFontChange = (next: CalendarFontSelection) => {
    setUnitFontSelection(next);
    saveCalendarFont(next);
    saveUnitPreferences({ font: next }).catch(() => {});
  };

  const handleUnitArtModeChange = (next: CalendarArtMode) => {
    setUnitArtMode(next);
    saveCalendarArtMode(next);
    saveUnitPreferences({ artMode: next }).catch(() => {});
  };

  const handleUnitExportPromoChange = (next: string) => {
    setUnitExportPromoText(next);
    try {
      window.localStorage.setItem('ck_unit_export_promo_text', next);
    } catch {
      // Ignore storage errors
    }
    if (promoSaveTimerRef.current !== null) {
      window.clearTimeout(promoSaveTimerRef.current);
    }
    promoSaveTimerRef.current = window.setTimeout(() => {
      promoSaveTimerRef.current = null;
      saveUnitPreferences({ exportPromoText: next }).catch(() => {});
    }, 500);
  };

  const handleUnitRatesSave = async (nextRates: { weekdayRate: number; weekendRate: number }) => {
    setUnitWeekdayRate(nextRates.weekdayRate);
    setUnitWeekendRate(nextRates.weekendRate);
    try {
      window.localStorage.setItem(
        'ck_generator_rates_v1',
        JSON.stringify({
          weekdayRate: nextRates.weekdayRate,
          weekendRate: nextRates.weekendRate,
        })
      );
    } catch {
      // Ignore storage errors
    }
    if (generatorIframeRef.current?.contentWindow) {
      generatorIframeRef.current.contentWindow.postMessage(
        {
          type: 'ck-rates-sync',
          weekdayRate: nextRates.weekdayRate,
          weekendRate: nextRates.weekendRate,
        },
        window.location.origin
      );
    }
    await saveUnitPreferences({
      weekdayRate: nextRates.weekdayRate,
      weekendRate: nextRates.weekendRate,
    });
    if (nextRates.weekdayRate === nextRates.weekendRate) {
      showToast(`Saved flat rate: ₱${nextRates.weekdayRate.toLocaleString('en-US')}/night`);
    } else {
      showToast(
        `Saved rates: ₱${nextRates.weekdayRate.toLocaleString('en-US')} weekday · ₱${nextRates.weekendRate.toLocaleString('en-US')} weekend/peak`
      );
    }
  };

  const handleUnitWifiSave = async (nextWifi: {
    wifiSsid: string;
    wifiPassword: string;
    lockboxPin: string;
  }) => {
    const cleanedSsid = nextWifi.wifiSsid.trim() || DEFAULT_WIFI_SSID;
    const cleanedPassword = nextWifi.wifiPassword.trim() || UNIT_WIFI_PASSWORD;
    const cleanedLockbox = nextWifi.lockboxPin.trim() || DEFAULT_UNIT_LOCKBOX_PIN;
    setUnitWifiSsid(cleanedSsid);
    setUnitWifiPassword(cleanedPassword);
    setUnitLockboxPin(cleanedLockbox);
    try {
      window.localStorage.setItem('ck_unit_wifi_ssid_v1', cleanedSsid);
      window.localStorage.setItem('ck_unit_wifi_password_v1', cleanedPassword);
      window.localStorage.setItem('ck_unit_lockbox_pin_v1', cleanedLockbox);
    } catch {
      // Ignore storage errors
    }
    if (generatorIframeRef.current?.contentWindow) {
      generatorIframeRef.current.contentWindow.postMessage(
        {
          type: 'ck-wifi-sync',
          wifiSsid: cleanedSsid,
          wifiPassword: cleanedPassword,
        },
        window.location.origin
      );
    }
    await saveUnitPreferences({
      wifiSsid: cleanedSsid,
      wifiPassword: cleanedPassword,
      lockboxPin: cleanedLockbox,
    });
    showToast(`Saved Wi-Fi & Lockbox settings (${cleanedSsid})`);
  };

  return (
    <div
      style={isUnitView ? activeUnitTheme.cssVars : undefined}
      className={
        isUnitView
          ? `relative min-h-screen bg-[var(--unit-bg)] text-[var(--unit-fg)] ${activeUnitTheme.paperClass} transition-colors duration-200`
          : 'relative min-h-screen bg-[#09090b] text-zinc-100'
      }
    >
      {showAmbientSala && (
        <>
          <img
            src={salaBg}
            alt=""
            aria-hidden="true"
            className="fixed inset-0 w-full h-full object-cover object-center opacity-[0.12] pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-gradient-to-b from-[#09090b]/70 via-[#09090b]/85 to-[#09090b]/95 pointer-events-none"
          />
        </>
      )}
      <div className="relative z-10 p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-5 max-w-7xl mx-auto">
        {/* Top Header */}
      <header
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b ${
          isUnitView ? 'border-[var(--unit-border)]' : 'border-zinc-800/80'
        }`}
      >
        {isUnitView ? (
          <div className="flex items-center gap-2.5">
            <img
              src={activeUnitTheme.isLight ? logoHorizontalColor : logoHorizontalDark}
              alt="CK Transient Inn · Baguio City"
              className="h-12 sm:h-14 w-auto max-w-[205px] sm:max-w-[240px] object-contain shrink-0"
            />
            <h1 className="sr-only">CK Transient Inn — Unit 4-224</h1>
            <span className="text-[11px] px-2 py-0.5 rounded-md border font-medium bg-[var(--unit-accent-soft)] border-[var(--unit-border)] text-[var(--unit-accent-text)] shrink-0">
              Unit 4-224
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <img
              src={logoImg}
              alt="CK Transient Inn"
              className="w-10 h-10 rounded-xl object-cover border shrink-0 border-zinc-800"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-zinc-50">
                  CK-Planner
                </h1>
                <span className="text-[11px] px-2 py-0.5 rounded-md border font-medium bg-zinc-900 border-zinc-800 text-zinc-300">
                  {isAdmin ? 'Taxi' : 'Taxi · Read-only'}
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                Taxi Operations · Baguio City
              </p>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
          {isAdmin && (
            <div
              role="tablist"
              aria-label="Planner switcher"
              className={`flex items-center p-1 rounded-lg border w-full sm:w-auto ${
                isUnitView
                  ? 'bg-[var(--unit-surface)] border-[var(--unit-border)]'
                  : 'bg-[#111113] border-zinc-800/80'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={resolvedPlanner === 'unit'}
                onClick={() => switchPlanner('unit')}
                className={`flex-1 sm:flex-none justify-center flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  resolvedPlanner === 'unit'
                    ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                    : isUnitView
                    ? 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Unit 4-224</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={resolvedPlanner === 'taxi'}
                onClick={() => switchPlanner('taxi')}
                className={`flex-1 sm:flex-none justify-center flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  resolvedPlanner === 'taxi'
                    ? 'bg-zinc-800 text-zinc-50'
                    : isUnitView
                    ? 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Car className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Taxi</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setIsOpsAiOpen(true)}
                className={`p-2.5 rounded-lg border transition-colors shrink-0 ${isUnitView ? 'border-[var(--unit-border)] bg-[var(--unit-surface)] text-emerald-500 hover:bg-[var(--unit-surface-muted)]' : 'border-zinc-800 bg-zinc-900/60 text-emerald-400 hover:text-emerald-300 hover:bg-zinc-900'}`}
                aria-label="CK AI Assistant"
                title="CK AI Assistant — Ops Q&A & Quick Voice Entry"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                resolvedPlanner === 'taxi'
                  ? setTaxiRefreshKey((k) => k + 1)
                  : loadAllBookings()
              }
              disabled={resolvedPlanner === 'taxi' ? isLoadingTaxi : isLoadingBookings}
              className={`p-2.5 rounded-lg border transition-colors disabled:opacity-50 shrink-0 ${
                isUnitView
                  ? 'border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)]'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
              aria-label="Refresh schedule"
              title="Refresh schedule"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  (resolvedPlanner === 'taxi' ? isLoadingTaxi : isLoadingBookings)
                    ? 'animate-spin'
                    : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {isAdmin &&
              (resolvedPlanner === 'unit' ? (
                <button
                  type="button"
                  onClick={() => openModalWithDate(undefined)}
                  className="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-lg bg-[var(--unit-accent)] text-white hover:opacity-90 text-sm font-medium transition-opacity flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Reservation</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAddDriverModalOpen(true)}
                  className="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-sm font-medium transition-colors flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Driver</span>
                </button>
              ))}

            <button
              type="button"
              onClick={handleLogout}
              className={`${
                isAdmin ? '' : 'flex-1 sm:flex-none justify-center '
              }px-3 py-2 rounded-lg border transition-colors flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                isUnitView
                  ? 'border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-muted)] hover:text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)]'
                  : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
              }`}
              title={adminUsername ? `Signed in as ${adminUsername}` : 'Log out'}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </header>

      {resolvedPlanner === 'taxi' || !isAdmin ? (
        <>
          <TaxiPlanner
            readOnly={!isAdmin}
            refreshKey={taxiRefreshKey}
            onLoadingChange={setIsLoadingTaxi}
            onUnauthorized={handleUnauthorized}
          />
          {isAdmin && (
            <TaxiAddDriverModal
              isOpen={isAddDriverModalOpen}
              onClose={() => setIsAddDriverModalOpen(false)}
              onDriverCreated={() => setTaxiRefreshKey((k) => k + 1)}
              onUnauthorized={handleUnauthorized}
            />
          )}
        </>
      ) : (
        <>
          {/* Error Banner */}
          {fetchErrorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3"
            >
              <span>{fetchErrorMessage}</span>
              <button
                type="button"
                onClick={loadAllBookings}
                className="text-xs font-medium underline hover:text-rose-100 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {/* Key Metric Stats */}
          <StatCards
            bookings={bookings}
            displayMonth={displayMonth}
            isLoading={isLoadingBookings}
            isLight={activeUnitTheme.isLight}
            onSelectPending={() => {
              setTableStatusFilter('pending');
              setActiveViewTab('table');
            }}
            onSelectBooking={openModalToEdit}
          />

          {/* View Switcher Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Schedule view"
              className="flex items-center p-1 rounded-lg bg-[var(--unit-surface)] border border-[var(--unit-border)] w-full sm:w-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeViewTab === 'timeline'}
                onClick={() => setActiveViewTab('timeline')}
                className={`flex-1 sm:flex-none justify-center flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeViewTab === 'timeline'
                    ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                    : 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeViewTab === 'table'}
                onClick={() => {
                  setTableStatusFilter('all');
                  setActiveViewTab('table');
                }}
                className={`flex-1 sm:flex-none justify-center flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeViewTab === 'table'
                    ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                    : 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bookings</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeViewTab === 'generator'}
                onClick={() => {
                  setHasMountedGenerator(true);
                  setActiveViewTab('generator');
                }}
                className={`flex-1 sm:flex-none justify-center flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeViewTab === 'generator'
                    ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                    : 'text-[var(--unit-muted)] hover:text-[var(--unit-fg)]'
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Generator</span>
              </button>
            </div>

            <div className="relative flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
              <span className="text-xs text-[var(--unit-muted)] tabular-nums">
                {bookings.length} {bookings.length === 1 ? 'reservation' : 'reservations'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const filename = downloadUnitMonthlyCsv({ displayMonth, bookings });
                  showToast(`Exported ${filename}`);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface)] text-xs font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeUnitTheme.focusRing}`}
                title={`Export ${format(displayMonth, 'MMMM yyyy')} bookings as CSV`}
              >
                <Download className="w-3.5 h-3.5 text-[var(--unit-accent-text)]" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
              <UnitRatesPopover
                weekdayRate={unitWeekdayRate}
                weekendRate={unitWeekendRate}
                activeTheme={activeUnitTheme}
                onSaveRates={handleUnitRatesSave}
              />
              <button
                type="button"
                onClick={() => setIsWifiModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface)] text-xs font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeUnitTheme.focusRing}`}
                title="Unit 4-224 Guest Wi-Fi QR Code & Password"
              >
                <Wifi className="w-3.5 h-3.5 text-[var(--unit-accent-text)]" aria-hidden="true" />
                <span>Wi-Fi QR</span>
              </button>
              <button
                type="button"
                onClick={() => setIsIcalModalOpen(true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--unit-border)] bg-[var(--unit-surface)] text-xs font-medium text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeUnitTheme.focusRing}`}
                title="iCal (.ics) export & external calendar sync"
              >
                <CalendarSync className="w-3.5 h-3.5 text-[var(--unit-accent-text)]" aria-hidden="true" />
                <span>iCal Sync</span>
              </button>
              <FontPicker
                selection={unitFontSelection}
                activeTheme={activeUnitTheme}
                activeFont={activeUnitFont}
                onSelect={handleUnitFontChange}
              />
              <ThemePicker
                selection={unitThemeSelection}
                activeTheme={activeUnitTheme}
                onSelect={handleUnitThemeChange}
              />
            </div>
          </div>

          {/* Main View Area */}
          {activeViewTab === 'timeline' && (
            <PlannerTimeline
              bookings={bookings}
              displayMonth={displayMonth}
              activeTheme={activeUnitTheme}
              activeFontClass={activeUnitFont.cssClass}
              artMode={unitArtMode}
              onArtModeChange={handleUnitArtModeChange}
              exportPromoText={unitExportPromoText}
              onExportPromoTextChange={handleUnitExportPromoChange}
              weekdayRate={unitWeekdayRate}
              weekendRate={unitWeekendRate}
              wifiPassword={unitWifiPassword}
              lockboxPin={unitLockboxPin}
              onChangeDisplayMonth={setDisplayMonth}
              onSelectBookingDate={openModalWithDate}
              onEditBooking={openModalToEdit}
              onBookingsChanged={loadAllBookings}
              onOpenGenerator={openInGenerator}
              onExportNotice={showToast}
              onUnauthorized={handleUnauthorized}
              isLoading={isLoadingBookings}
            />
          )}
          {activeViewTab === 'table' && (
            <BookingsTable
              bookings={bookings}
              isLoading={isLoadingBookings}
              initialStatusFilter={tableStatusFilter}
              isLight={activeUnitTheme.isLight}
              wifiPassword={unitWifiPassword}
              lockboxPin={unitLockboxPin}
              onBookingsChanged={loadAllBookings}
              onEditBooking={openModalToEdit}
              onOpenGenerator={openInGenerator}
              onNotify={showToast}
              onUnauthorized={handleUnauthorized}
            />
          )}
          {(hasMountedGenerator || activeViewTab === 'generator') && (
            <div
              className={`bg-[var(--unit-surface)] border border-[var(--unit-border)] rounded-xl overflow-hidden ${
                activeViewTab === 'generator' ? '' : 'hidden'
              }`}
            >
              <div className="px-4 py-2.5 border-b border-[var(--unit-border)] flex items-center justify-between gap-2 text-xs text-[var(--unit-muted)]">
                <span>Receipt &amp; Gate Authorization Generator</span>
                <a
                  href={generatorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[var(--unit-fg)] hover:opacity-80 transition-opacity"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open in new tab</span>
                </a>
              </div>
              <iframe
                ref={generatorIframeRef}
                src="/generator/"
                onLoad={() => {
                  syncThemeToGenerator();
                  syncWifiToGenerator();
                }}
                title="CK Receipt & Gate Authorization Generator"
                className="w-full h-[78dvh] sm:h-[82vh] min-h-[580px] sm:min-h-[720px] border-0 bg-transparent"
              />
            </div>
          )}

          {/* Booking Intake / Edit Modal */}
          <BookingModal
            isOpen={isModalOpen}
            initialCheckIn={prefillCheckInDate}
            initialCheckOut={prefillCheckOutDate}
            editingBooking={editingBooking}
            prefillDraft={prefillBookingDraft}
            weekdayRate={unitWeekdayRate}
            weekendRate={unitWeekendRate}
            wifiPassword={unitWifiPassword}
            lockboxPin={unitLockboxPin}
            onCloseModal={() => {
              setIsModalOpen(false);
              setPrefillCheckInDate(undefined);
              setPrefillCheckOutDate(undefined);
              setEditingBooking(null);
              setPrefillBookingDraft(null);
            }}
            onBookingCreated={loadAllBookings}
            onNotify={showToast}
            onUnauthorized={handleUnauthorized}
          />

          <WifiQrModal
            isOpen={isWifiModalOpen}
            initialSsid={unitWifiSsid}
            initialPassword={unitWifiPassword}
            initialLockboxPin={unitLockboxPin}
            onSaveWifi={handleUnitWifiSave}
            onNotice={showToast}
            onClose={() => setIsWifiModalOpen(false)}
          />

          <IcalSyncModal
            isOpen={isIcalModalOpen}
            activeTheme={activeUnitTheme}
            onClose={() => setIsIcalModalOpen(false)}
            onSynced={(importedCount) => {
              if (importedCount > 0) loadAllBookings();
            }}
            onNotice={showToast}
            onUnauthorized={handleUnauthorized}
          />
        </>
      )}
      </div>

      {isAdmin && (
        <AdminAiDrawer
          isOpen={isOpsAiOpen}
          onClose={() => setIsOpsAiOpen(false)}
          onOpenPrefilledBooking={openModalWithPrefillDraft}
          onTaxiUpdated={() => {
            setTaxiRefreshKey((k) => k + 1);
            showToast('Saved to Taxi Planner');
          }}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {toast && (
        <div
          role={toast.level === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`fixed bottom-5 right-5 left-5 sm:left-auto sm:max-w-md z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl border bg-[#111113]/95 backdrop-blur-md shadow-2xl text-xs sm:text-sm font-medium ${
            toast.level === 'error'
              ? 'border-rose-500/60 text-rose-200'
              : 'border-emerald-500/60 text-emerald-100'
          }`}
        >
          {toast.level === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
