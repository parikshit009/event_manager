'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

type Flash = { type: 'success' | 'error'; message: string };

export default function AuthShell() {
  const router = useRouter();
  const [loginForm, setLoginForm] = useState({ name: '', code: '' });
  const [signupForm, setSignupForm] = useState({ name: '', email: '', message: '' });
  const [loading, setLoading] = useState(false);
  const [signupLoading, setSignupLoading] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [signupFlash, setSignupFlash] = useState<Flash | null>(null);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setFlash(null);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: loginForm.name.trim(),
          code: loginForm.code.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Login failed');
      }
      router.refresh();
    } catch (error) {
      setFlash({
        type: 'error',
        message: error instanceof Error ? error.message : 'Login failed',
      });
    } finally {
      setLoading(false);
    }
  }

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSignupLoading(true);
    setSignupFlash(null);
    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: signupForm.name.trim(),
          email: signupForm.email.trim() || undefined,
          message: signupForm.message.trim() || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Request failed');
      }
      setSignupFlash({
        type: 'success',
        message: 'Request received. Admin will approve your access soon.',
      });
      setSignupForm({ name: '', email: '', message: '' });
    } catch (error) {
      setSignupFlash({
        type: 'error',
        message: error instanceof Error ? error.message : 'Request failed',
      });
    } finally {
      setSignupLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-16 text-slate-50">
      <div className="mx-auto grid w-full max-w-5xl gap-6 md:grid-cols-2">
        <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-8">
          <p className="text-sm uppercase tracking-[0.3em] text-slate-500">Secure Portal</p>
          <h1 className="mt-3 text-3xl font-semibold text-white">Sign in to control entry</h1>
          <p className="mt-2 text-sm text-slate-400">
            Use the access code provided by the admin to issue invites and run the gate scanner.
          </p>

          {flash && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                flash.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              {flash.message}
            </div>
          )}

          <form className="mt-6 space-y-5" onSubmit={handleLogin}>
            <div>
              <label className="text-xs uppercase tracking-widest text-slate-400">Name</label>
              <input
                className="mt-2 w-full rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                placeholder="parikshit"
                value={loginForm.name}
                onChange={(event) => setLoginForm((prev) => ({ ...prev, name: event.target.value }))}
                required
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-widest text-slate-400">Access code</label>
              <input
                className="mt-2 w-full rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                placeholder="****"
                value={loginForm.code}
                onChange={(event) => setLoginForm((prev) => ({ ...prev, code: event.target.value }))}
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-lg shadow-white/30 transition hover:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900/40 p-8">
          <p className="text-sm uppercase tracking-[0.3em] text-slate-500">Need access?</p>
          <h2 className="mt-3 text-2xl font-semibold text-white">Request approval</h2>
          <p className="mt-2 text-sm text-slate-400">
            Submit your details and the admin will approve your profile. You&apos;ll receive a unique code once approved.
          </p>

          {signupFlash && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
                signupFlash.type === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              {signupFlash.message}
            </div>
          )}

          <form className="mt-6 space-y-5" onSubmit={handleSignup}>
            <div>
              <label className="text-xs uppercase tracking-widest text-slate-400">Full name</label>
              <input
                className="mt-2 w-full rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                placeholder="Your name"
                value={signupForm.name}
                onChange={(event) => setSignupForm((prev) => ({ ...prev, name: event.target.value }))}
                required
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-widest text-slate-400">Email</label>
              <input
                type="email"
                className="mt-2 w-full rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                placeholder="you@example.com"
                value={signupForm.email}
                onChange={(event) => setSignupForm((prev) => ({ ...prev, email: event.target.value }))}
              />
            </div>
            <div>
              <label className="text-xs uppercase tracking-widest text-slate-400">Notes for admin</label>
              <textarea
                className="mt-2 w-full rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                rows={4}
                placeholder="Share context about your role or event responsibilities."
                value={signupForm.message}
                onChange={(event) => setSignupForm((prev) => ({ ...prev, message: event.target.value }))}
              />
            </div>
            <button
              type="submit"
              disabled={signupLoading}
              className="w-full rounded-2xl border border-slate-700 px-4 py-3 text-sm font-semibold text-white transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {signupLoading ? 'Submitting...' : 'Request access'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}


