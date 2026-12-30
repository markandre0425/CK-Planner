import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Lock } from 'lucide-react';
import { loginAdmin, SessionRole } from '../api.js';
import livingroomBg from '../assets/backgrounds/livingroom.webp';
import salaBg from '../assets/backgrounds/sala.webp';
import loftBg from '../assets/backgrounds/loft.webp';
import kitchenBg from '../assets/backgrounds/kitchen.webp';
import parkingBg from '../assets/backgrounds/parking.webp';
import logoHorizontalDark from '../assets/icons/ck-horizontal-on-dark.svg';

interface LoginScreenProps {
  onLoggedIn: (username: string, role: SessionRole) => void;
}

const PROPERTY_BACKDROPS = [livingroomBg, salaBg, loftBg, kitchenBg, parkingBg];

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoggedIn }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [backdropIndex, setBackdropIndex] = useState(0);

  useEffect(() => {
    const timerId = window.setInterval(() => {
      setBackdropIndex((prevIdx) => (prevIdx + 1) % PROPERTY_BACKDROPS.length);
    }, 7500);
    return () => window.clearInterval(timerId);
  }, []);

  const handlePasswordKeyEvent = (keyEvent: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof keyEvent.getModifierState === 'function') {
      setCapsLockOn(keyEvent.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    try {
      setIsSubmitting(true);
      const session = await loginAdmin(username.trim(), password);
      onLoggedIn(session.username || username.trim(), session.role || 'admin');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sign in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 rounded-2xl overflow-hidden border border-zinc-800/90 shadow-2xl bg-[#0d0d10]">
        {/* Left: Property Photo Showcase */}
        <div className="relative min-h-[180px] sm:min-h-[220px] md:min-h-[480px] overflow-hidden flex items-end p-6 sm:p-8">
          {PROPERTY_BACKDROPS.map((backdropSrc, idx) => (
            <img
              key={backdropSrc}
              src={backdropSrc}
              alt=""
              aria-hidden="true"
              className={`absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none transition-opacity duration-1000 login-ken-burns ${
                idx === backdropIndex ? 'opacity-80' : 'opacity-0'
              }`}
            />
          ))}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#09090b] via-[#09090b]/35 to-[#09090b]/25 pointer-events-none"
          />
          <div className="relative z-10">
            <img
              src={logoHorizontalDark}
              alt="CK Transient Inn"
              className="h-11 sm:h-12 w-auto max-w-full object-contain drop-shadow"
            />
            <h1 className="sr-only">CK Transient Inn — CK-Planner</h1>
          </div>
        </div>

        {/* Right: Clean Sign-In Form */}
        <div className="p-6 sm:p-10 flex items-center justify-center border-t md:border-t-0 md:border-l border-zinc-800/80 bg-[#0d0d10]">
          <div className="w-full max-w-sm space-y-5">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-username"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Username
                </label>
                <input
                  id="admin-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Password
                  </label>
                  {capsLockOn && (
                    <span className="text-[10px] font-medium text-amber-300">
                      Caps Lock is on
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onKeyUp={handlePasswordKeyEvent}
                    onKeyDown={handlePasswordKeyEvent}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-zinc-400 hover:text-zinc-100 transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-zinc-950 text-sm font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
