import React, { useState } from 'react';
import { Lock, AlertTriangle } from 'lucide-react';
import { loginAdmin, SessionRole } from '../api.js';
import livingroomBg from '../assets/backgrounds/livingroom.webp';
import logoImg from '../assets/icons/logo.webp';

interface LoginScreenProps {
  onLoggedIn: (username: string, role: SessionRole) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoggedIn }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    <div className="relative min-h-screen bg-[#09090b] text-zinc-100 flex items-center justify-center p-4 overflow-hidden">
      <img
        src={livingroomBg}
        alt=""
        aria-hidden="true"
        className="fixed inset-0 w-full h-full object-cover object-center opacity-35 scale-105 blur-[2px] pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-b from-[#09090b]/75 via-[#09090b]/70 to-[#09090b]/90 pointer-events-none"
      />
      <div className="relative z-10 w-full max-w-sm bg-[#111113]/90 backdrop-blur-md border border-zinc-800/90 rounded-xl shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <img
            src={logoImg}
            alt="CK Transient Inn"
            className="w-11 h-11 rounded-xl object-cover border border-zinc-800 shrink-0"
          />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-50">CK-Planner</h1>
            <p className="text-xs text-zinc-400">Admin &amp; Staff sign-in</p>
          </div>
        </div>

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
            <label
              htmlFor="admin-password"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 rounded-lg bg-zinc-100 hover:bg-white disabled:opacity-50 text-zinc-950 text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
