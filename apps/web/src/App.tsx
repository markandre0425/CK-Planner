import { useState, useEffect, useCallback } from 'react';
import { Plus, Calendar, ListFilter, RefreshCw, Home, LogOut } from 'lucide-react';
import { BookingRecord } from './types.js';
import {
  fetchAllBookings,
  fetchSession,
  logoutAdmin,
  UnauthorizedError,
} from './api.js';
import { BookingModal } from './components/BookingModal.js';
import { PlannerTimeline } from './components/PlannerTimeline.js';
import { BookingsTable } from './components/BookingsTable.js';
import { StatCards } from './components/StatCards.js';
import { LoginScreen } from './components/LoginScreen.js';

export function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>(
    'checking'
  );
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(true);
  const [fetchErrorMessage, setFetchErrorMessage] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeViewTab, setActiveViewTab] = useState<'timeline' | 'table'>('timeline');

  const handleUnauthorized = useCallback(() => {
    setAuthStatus('unauthenticated');
    setAdminUsername(null);
    setBookings([]);
    setIsModalOpen(false);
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
          setAdminUsername(session.username || 'admin');
          setAuthStatus('authenticated');
        } else {
          setAuthStatus('unauthenticated');
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to verify session:', err);
        setAuthStatus('unauthenticated');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      loadAllBookings();
    }
  }, [authStatus, loadAllBookings]);

  const handleLogout = async () => {
    await logoutAdmin();
    handleUnauthorized();
  };

  if (authStatus === 'checking') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-400 flex items-center justify-center text-sm">
        Checking session...
      </div>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LoginScreen
        onLoggedIn={(username) => {
          setAdminUsername(username);
          setAuthStatus('authenticated');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 max-w-7xl mx-auto">
      {/* Top Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 shadow-lg shadow-blue-500/20 text-white">
            <Home className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-white">CK-Planner</h1>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-medium">
                Unit 4-224
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Reservation schedule, channel intake, and conflict-free planner
            </p>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
          <button
            onClick={loadAllBookings}
            disabled={isLoadingBookings}
            className="p-2.5 rounded-xl border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-900 transition-colors disabled:opacity-50"
            title="Refresh schedule"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingBookings ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex-1 sm:flex-none justify-center px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-all flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add Reservation</span>
          </button>

          <button
            onClick={handleLogout}
            className="px-3 py-2.5 rounded-xl border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-900 transition-colors flex items-center gap-1.5 text-xs font-medium"
            title={adminUsername ? `Signed in as ${adminUsername}` : 'Log out'}
          >
            <LogOut className="w-4 h-4" />
            <span>Log out</span>
          </button>
        </div>
      </header>

      {/* Error Banner */}
      {fetchErrorMessage && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-sm flex items-center justify-between">
          <span>{fetchErrorMessage}</span>
          <button
            onClick={loadAllBookings}
            className="text-xs underline hover:text-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {/* Key Metric Stats */}
      <StatCards bookings={bookings} />

      {/* View Switcher Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 sm:pt-2">
        <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-slate-800 w-full sm:w-auto">
          <button
            onClick={() => setActiveViewTab('timeline')}
            className={`flex-1 sm:flex-none justify-center flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeViewTab === 'timeline'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
              }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Timeline Calendar</span>
          </button>
          <button
            onClick={() => setActiveViewTab('table')}
            className={`flex-1 sm:flex-none justify-center flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${activeViewTab === 'table'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
              }`}
          >
            <ListFilter className="w-3.5 h-3.5" />
            <span>Bookings Table</span>
          </button>
        </div>

        <span className="text-xs text-slate-500">
          Showing {bookings.length} reservations
        </span>
      </div>

      {/* Main View Area */}
      {activeViewTab === 'timeline' ? (
        <PlannerTimeline bookings={bookings} />
      ) : (
        <BookingsTable
          bookings={bookings}
          onBookingDeleted={loadAllBookings}
          onUnauthorized={handleUnauthorized}
        />
      )}

      {/* Booking Intake Modal */}
      <BookingModal
        isOpen={isModalOpen}
        onCloseModal={() => setIsModalOpen(false)}
        onBookingCreated={loadAllBookings}
        onUnauthorized={handleUnauthorized}
      />
    </div>
  );
}

export default App;
