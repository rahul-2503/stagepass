import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { api } from '../services/api';
import { HeroBentoMosaic } from './EditorialIllustrations';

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
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="grid items-center gap-8 lg:grid-cols-12">
        {/* Left Tilted Color-Blocked Bento Poster Collage */}
        <div className="lg:col-span-7">
          <div className="mb-6">
            <span className="inline-block rounded-full bg-[#2D105A] px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
              Live Box Office · Real-Time Sync
            </span>
            <h1 className="font-display mt-3 text-4xl font-bold leading-[1.05] tracking-tight text-[#141413] sm:text-5xl">
              Live seats, zero double-bookings, instant updates.
            </h1>
          </div>

          <div className="transform transition-transform duration-500 lg:-rotate-2 hover:rotate-0">
            <HeroBentoMosaic />
          </div>
        </div>

        {/* Right High-Contrast Auth Card */}
        <div className="rounded-3xl border border-[#DED9CE] bg-white p-8 shadow-xl sm:p-10 lg:col-span-5">
          {resumeNotice && (
            <div
              role="status"
              className="mb-6 rounded-2xl bg-[#FFE169] px-4 py-3 text-xs font-semibold text-[#211A04]"
            >
              Your session expired while reserving{' '}
              <strong>
                {resumeNotice.tickets} ticket(s) for {resumeNotice.eventName || 'your selected event'}
              </strong>
              . Sign back in as <strong>{resumeNotice.email}</strong> to resume automatically, or
              sign in with another account for a fresh view.
            </div>
          )}

          <div className="flex items-center gap-6 border-b border-[#DED9CE] pb-3.5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`pb-2 text-sm font-bold transition ${
                mode === 'login'
                  ? 'border-b-2 border-[#2D105A] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`pb-2 text-sm font-bold transition ${
                mode === 'register'
                  ? 'border-b-2 border-[#2D105A] text-[#141413]'
                  : 'text-[#5C5B57] hover:text-[#141413]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-bold text-[#5C5B57]">
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5C5B57]" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Rahul Sharma"
                    className="w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 py-2.5 pl-10 pr-3 text-sm text-[#141413] transition focus:border-[#2D105A] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-bold text-[#5C5B57]">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5C5B57]" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@stagepass.dev"
                  className="w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 py-2.5 pl-10 pr-3 text-sm text-[#141413] transition focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-bold text-[#5C5B57]">
                Password
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5C5B57]" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 py-2.5 pl-10 pr-3 text-sm text-[#141413] transition focus:border-[#2D105A] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdminField((v) => !v)}
                  className="text-xs font-bold text-[#2D105A] hover:underline"
                >
                  {showAdminField ? 'Hide admin registration code' : 'Have an admin registration code?'}
                </button>
                {showAdminField && (
                  <div className="relative mt-2">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#5C5B57]" />
                    <input
                      id="auth-admin-secret"
                      type="password"
                      value={adminSecret}
                      onChange={(e) => setAdminSecret(e.target.value)}
                      placeholder="Admin registration secret"
                      className="w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 py-2.5 pl-10 pr-3 text-sm text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-xl bg-[#EE4D1E]/10 px-3.5 py-2.5 text-xs font-bold text-[#B92B07]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#2D105A] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#EE4D1E] disabled:opacity-60"
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                  ? 'Sign In to StagePass'
                  : 'Create Account'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-7 border-t border-[#DED9CE] pt-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5B57]">
              Seeded Local Accounts (Quick Fill)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo('user@stagepass.dev', 'User@1234')}
                className="rounded-full bg-[#73EFE0] px-3.5 py-1.5 text-xs font-bold text-[#0E2422] transition hover:scale-105"
              >
                Attendee (user@stagepass.dev)
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@stagepass.dev', 'Admin@1234')}
                className="rounded-full bg-[#FFE169] px-3.5 py-1.5 text-xs font-bold text-[#211A04] transition hover:scale-105"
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
