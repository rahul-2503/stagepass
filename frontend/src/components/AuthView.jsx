import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { api } from '../services/api';
import { HangingFoliage, HeroStageIllustration } from './EditorialIllustrations';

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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="relative grid overflow-hidden rounded-2xl border border-[#EAE4DA] bg-white shadow-sm lg:grid-cols-12">
        {/* Left Editorial Illustrated Sky Panel */}
        <div className="relative flex flex-col justify-between bg-gradient-to-b from-[#1E88C7] to-[#3AA3DC] p-8 text-white lg:col-span-6 lg:min-h-[560px]">
          <HangingFoliage className="animate-leaf-sway absolute -top-2 right-6 h-36 w-28 opacity-95" />

          <div className="relative z-10 max-w-md pt-4">
            <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
              Live Box Office
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Get ready for live seats that never double-book.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-white/90">
              Browse concerts, sports, conferences, and theatre shows with instant seat updates,
              locked ticket pricing, and hassle-free cancellations.
            </p>
          </div>

          <div className="relative z-10 -mx-8 -mb-8 mt-6 h-64">
            <HeroStageIllustration activeCount={4} />
          </div>
        </div>

        {/* Right Crisp White Auth Form */}
        <div className="flex flex-col justify-center p-8 sm:p-12 lg:col-span-6">
          {resumeNotice && (
            <div
              role="status"
              className="mb-6 rounded-xl border border-[#EE4D1E]/30 bg-[#EE4D1E]/10 px-4 py-3 text-xs font-medium text-[#8B270B]"
            >
              Your session expired while reserving{' '}
              <strong>
                {resumeNotice.tickets} ticket(s) for {resumeNotice.eventName || 'your selected event'}
              </strong>
              . Sign back in as <strong>{resumeNotice.email}</strong> to resume automatically, or
              sign in with another account for a fresh view.
            </div>
          )}

          <div className="flex items-center gap-6 border-b border-[#EAE4DA] pb-4">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`pb-2 text-sm font-bold transition ${
                mode === 'login'
                  ? 'border-b-2 border-[#EE4D1E] text-[#171717]'
                  : 'text-[#5C5B57] hover:text-[#171717]'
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
                  ? 'border-b-2 border-[#EE4D1E] text-[#171717]'
                  : 'text-[#5C5B57] hover:text-[#171717]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-[#5C5B57]">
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
                    className="w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/60 py-2.5 pl-10 pr-3 text-sm text-[#171717] transition focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#5C5B57]">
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
                  className="w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/60 py-2.5 pl-10 pr-3 text-sm text-[#171717] transition focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-[#5C5B57]">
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
                  className="w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/60 py-2.5 pl-10 pr-3 text-sm text-[#171717] transition focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {mode === 'register' && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowAdminField((v) => !v)}
                  className="text-xs font-semibold text-[#1E88C7] hover:underline"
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
                      className="w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/60 py-2.5 pl-10 pr-3 text-sm text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-[#EE4D1E]/10 px-3 py-2 text-xs font-semibold text-[#B92B07]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#EE4D1E] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#D84014] disabled:opacity-60"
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

          {/* Seeded quick-fill buttons */}
          <div className="mt-8 border-t border-[#EAE4DA] pt-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C5B57]">
              Seeded Local Accounts (Quick Fill)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo('user@stagepass.dev', 'User@1234')}
                className="rounded-full border border-[#EAE4DA] bg-[#F7F4EF] px-3.5 py-1.5 text-xs font-semibold text-[#171717] transition hover:border-[#171717]"
              >
                Attendee (`user@stagepass.dev`)
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@stagepass.dev', 'Admin@1234')}
                className="rounded-full border border-[#EAE4DA] bg-[#F7F4EF] px-3.5 py-1.5 text-xs font-semibold text-[#171717] transition hover:border-[#171717]"
              >
                Admin (`admin@stagepass.dev`)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
