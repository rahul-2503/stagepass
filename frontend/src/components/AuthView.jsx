import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from '../services/api';

export function AuthView({ onAuthSuccess, resumeNotice }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(resumeNotice?.email ?? '');
  const [password, setPassword] = useState('');
  const [showAdminField, setShowAdminField] = useState(false);
  const [adminSecret, setAdminSecret] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({
              name,
              email,
              password,
              ...(showAdminField && adminSecret.trim() ? { adminSecret: adminSecret.trim() } : {}),
            });
      onAuthSuccess(result);
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, demoPassword) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError('');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8 lg:py-12">
      <div className="grid overflow-hidden border border-[#E4DFD6] bg-white lg:grid-cols-12">
        {/* Left Parisian Opera Architectural Campaign Panel */}
        <div className="relative flex min-h-[380px] flex-col justify-between overflow-hidden bg-[#0D0D0D] p-8 text-[#FAF9F6] sm:p-12 lg:col-span-7 lg:min-h-[580px]">
          <img
            src="/images/hero-atelier.jpg"
            alt="Parisian neoclassical foyer staircase in chiaroscuro sunlight"
            className="animate-slow-drift absolute inset-0 h-full w-full object-cover object-center opacity-80"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/45" />

          <div className="relative z-10 flex items-center gap-3 text-[10px] font-medium uppercase tracking-[0.28em] text-[#C5A869]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#C5A869]" />
            <span>Maison StagePass · Live Box Office</span>
          </div>

          <div className="relative z-10 max-w-lg">
            <p className="text-[10px] font-medium uppercase tracking-[0.28em] text-[#D6D0C6]">
              Autumn — Winter Season
            </p>
            <h1 className="font-serif mt-3 text-4xl font-normal leading-[1.05] tracking-[-0.015em] text-[#FAF9F6] sm:text-5xl">
              Curated Performances. <span className="italic text-[#E4DFD6]">Real-Time Precision.</span>
            </h1>
            <p className="mt-4 text-xs leading-relaxed text-[#D0CAC0] sm:text-sm">
              Every admission settles atomically at the authoritative ledger and synchronizes
              live across open browsers — zero double-bookings, instant availability updates.
            </p>
          </div>
        </div>

        {/* Right Alabaster Atelier Sign In Form */}
        <div className="flex flex-col justify-between bg-[#FAF9F6] p-8 sm:p-12 lg:col-span-5">
          <div>
            {resumeNotice && (
              <div
                role="status"
                className="mb-6 border-l-2 border-[#B89B5E] bg-[#F2EFE9] px-4 py-3 text-xs leading-relaxed text-[#0F0F0F]"
              >
                Your session expired while reserving{' '}
                <strong>
                  {resumeNotice.tickets} ticket(s) for{' '}
                  {resumeNotice.eventName || 'your selected event'}
                </strong>
                . Sign back in as <strong>{resumeNotice.email}</strong> to resume automatically, or
                sign in with another account for a fresh view.
              </div>
            )}

            <div className="flex items-center gap-8 border-b border-[#E4DFD6] pb-3.5">
              <button
                type="button"
                data-active={mode === 'login'}
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`nav-atelier pb-1.5 text-xs font-semibold uppercase tracking-[0.22em] transition ${
                  mode === 'login' ? 'text-[#0F0F0F]' : 'text-[#8E887E] hover:text-[#0F0F0F]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                data-active={mode === 'register'}
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`nav-atelier pb-1.5 text-xs font-semibold uppercase tracking-[0.22em] transition ${
                  mode === 'register' ? 'text-[#0F0F0F]' : 'text-[#8E887E] hover:text-[#0F0F0F]'
                }`}
              >
                Create Account
              </button>
            </div>

            <h2 className="font-serif mt-7 text-3xl font-normal text-[#0F0F0F]">
              {mode === 'login' ? 'Private Client Access' : 'Create Patron Account'}
            </h2>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rahul Sharma"
                    className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2.5 text-sm text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
                >
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@stagepass.dev"
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2.5 text-sm text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1.5 w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2.5 text-sm text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
                />
              </div>

              {mode === 'register' && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdminField((v) => !v)}
                    className="text-[11px] font-medium tracking-wide text-[#5E5B55] underline underline-offset-4 hover:text-[#0F0F0F]"
                  >
                    {showAdminField ? 'Hide admin registration code' : 'Have an admin registration code?'}
                  </button>
                  {showAdminField && (
                    <div className="mt-2">
                      <input
                        id="auth-admin-secret"
                        type="password"
                        value={adminSecret}
                        onChange={(e) => setAdminSecret(e.target.value)}
                        placeholder="Admin registration secret"
                        className="w-full border-0 border-b border-[#D2CCC0] bg-transparent py-2.5 text-sm text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="border-l-2 border-[#7A1F28] bg-[#7A1F28]/5 px-3.5 py-2.5 text-xs font-medium text-[#7A1F28]"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                style={{ '--atelier-fill': '#B89B5E' }}
                className="btn-atelier mt-2 inline-flex w-full items-center justify-center gap-3 bg-[#0F0F0F] px-6 py-3.5 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:opacity-60"
              >
                <span>
                  {submitting
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                      ? 'Sign In to StagePass'
                      : 'Create Account'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          <div className="mt-10 border-t border-[#E4DFD6] pt-6">
            <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[#8E887E]">
              Seeded Atelier Accounts (Quick Fill)
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => fillDemo('user@stagepass.dev', 'User@1234')}
                className="border border-[#D6D0C6] bg-white px-3.5 py-2 text-[11px] font-medium text-[#0F0F0F] transition hover:border-[#0F0F0F]"
              >
                Attendee (user@stagepass.dev)
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@stagepass.dev', 'Admin@1234')}
                className="border border-[#D6D0C6] bg-white px-3.5 py-2 text-[11px] font-medium text-[#0F0F0F] transition hover:border-[#0F0F0F]"
              >
                Admin (admin@stagepass.dev)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
