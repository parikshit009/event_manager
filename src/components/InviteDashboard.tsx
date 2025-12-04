'use client';

import clsx from 'clsx';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

type InviteTier = 'SINGLE' | 'DOUBLE' | 'TRIPLE' | 'FOUR';

interface Invite {
  id: string;
  guestName: string;
  contact: string | null;
  inviteType: InviteTier;
  maxEntries: number;
  entriesUsed: number;
  code: string;
  createdAt: string;
  remaining: number;
  isExhausted: boolean;
}

interface Flash {
  type: 'success' | 'error';
  message: string;
}

const inviteTypeLabels: Record<InviteTier, string> = {
  SINGLE: 'Single (1 entry)',
  DOUBLE: 'Double (2 entries)',
  TRIPLE: 'Triple (3 entries)',
  FOUR: 'Family (4 entries)',
};

const inviteOptions: { value: InviteTier; label: string; helper: string }[] = [
  { value: 'SINGLE', label: 'Single entry', helper: 'Admits 1 person' },
  { value: 'DOUBLE', label: 'Double entry', helper: 'Admits 2 people' },
  { value: 'TRIPLE', label: 'Triple entry', helper: 'Admits 3 people' },
  { value: 'FOUR', label: 'Four entry', helper: 'Admits up to 4 people' },
];

const defaultForm = {
  guestName: '',
  contact: '',
  inviteType: 'SINGLE' as InviteTier,
};

const phoneRegex = /^\+?[0-9]{10,15}$/;

type ScreenId = 'create' | 'scanner' | 'vault' | 'approvals';

type DetectedCode = {
  rawValue?: string;
};

const QrScanner = dynamic(
  () => import('@yudiel/react-qr-scanner').then((mod) => mod.Scanner),
  {
    ssr: false,
  }
);

function decodePayload(payload: string) {
  try {
    const parsed = JSON.parse(payload);
    if (parsed?.code) {
      return String(parsed.code);
    }
  } catch {
    // ignore parse errors
  }
  if (payload.includes(':')) {
    return payload.split(':').pop()?.trim() ?? payload.trim();
  }
  return payload.trim();
}

function getQrLink(code: string) {
  if (typeof window === 'undefined') {
    return `/api/qr/${code}`;
  }
  return `${window.location.origin}/api/qr/${code}`;
}

interface InviteDashboardProps {
  currentUser: {
    id: string;
    name: string;
    role: 'admin' | 'staff';
  };
}

interface PendingRequest {
  id: string;
  name: string;
  email: string | null;
  message: string | null;
  createdAt: string;
}

export default function InviteDashboard({ currentUser }: InviteDashboardProps) {
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [loadingInvites, setLoadingInvites] = useState(true);
  const [formState, setFormState] = useState(defaultForm);
  const [creating, setCreating] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [modalInvite, setModalInvite] = useState<Invite | null>(null);

  const [scannerInvite, setScannerInvite] = useState<Invite | null>(null);
  const [scannerMessage, setScannerMessage] = useState<string | null>(null);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [scannerEnabled, setScannerEnabled] = useState(true);
  const [activeScreen, setActiveScreen] = useState<ScreenId>('create');
  const [requests, setRequests] = useState<PendingRequest[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);

  function resetScannerView() {
    setScannerInvite(null);
    setScannerMessage(null);
    setScannerError(null);
    setManualCode('');
  }

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.refresh();
    }
  }

  const showFlash = useCallback((type: Flash['type'], message: string) => {
    setFlash({ type, message });
    const timer = setTimeout(() => setFlash(null), 5000);
    return () => clearTimeout(timer);
  }, []);

  const fetchInvites = useCallback(async () => {
    try {
      setLoadingInvites(true);
      const response = await fetch('/api/invites', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Failed to load invites');
      }
      const data = await response.json();
      setInvites(data.invites ?? []);
    } catch (error) {
      console.error(error);
      showFlash('error', error instanceof Error ? error.message : 'Failed to load invites');
    } finally {
      setLoadingInvites(false);
    }
  }, [showFlash]);

  useEffect(() => {
    fetchInvites();
  }, [fetchInvites]);

  const fetchSignupRequests = useCallback(async () => {
    if (currentUser.role !== 'admin') return;
    try {
      setRequestsLoading(true);
      const response = await fetch('/api/admin/signup-requests');
      if (!response.ok) {
        throw new Error('Failed to load requests');
      }
      const data = await response.json();
      setRequests(data.requests ?? []);
    } catch (error) {
      showFlash('error', error instanceof Error ? error.message : 'Failed to load requests');
    } finally {
      setRequestsLoading(false);
    }
  }, [currentUser.role, showFlash]);

  useEffect(() => {
    if (activeScreen === 'approvals' && currentUser.role === 'admin') {
      fetchSignupRequests();
    }
  }, [activeScreen, currentUser.role, fetchSignupRequests]);

  async function approveRequest(id: string) {
    try {
      setApprovingId(id);
      const response = await fetch(`/api/admin/signup-requests/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Failed to approve request');
      }
      showFlash(
        'success',
        `Approved ${data.request?.name ?? 'user'}. Share access code: ${data.accessCode}`
      );
      await fetchSignupRequests();
    } catch (error) {
      showFlash('error', error instanceof Error ? error.message : 'Failed to approve request');
    } finally {
      setApprovingId(null);
    }
  }

  async function handleDeleteInvite(invite: Invite) {
    const shouldDelete = window.confirm(
      `Delete invite for ${invite.guestName}? This cannot be undone.`
    );
    if (!shouldDelete) return;

    try {
      setDeletingCode(invite.code);
      const response = await fetch(`/api/invites/${invite.code}`, {
        method: 'DELETE',
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Failed to delete invite');
      }
      showFlash('success', `Invite for ${invite.guestName} deleted`);
      if (modalInvite?.code === invite.code) {
        setModalInvite(null);
      }
      await fetchInvites();
    } catch (error) {
      showFlash('error', error instanceof Error ? error.message : 'Failed to delete invite');
    } finally {
      setDeletingCode(null);
    }
  }

  function normalizeContact(value: string) {
    return value.replace(/\s+/g, '');
  }

  function validateContact(value: string) {
    if (!value.trim()) {
      return null;
    }
    const normalized = normalizeContact(value.trim());
    return phoneRegex.test(normalized) ? null : 'Enter 10-15 digits, optional leading +';
  }

  async function handleCreateInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationMessage = validateContact(formState.contact);
    setContactError(validationMessage);
    if (validationMessage) {
      return;
    }
    setCreating(true);
    setFlash(null);
    try {
      const contactValue = formState.contact.trim();
      const normalizedContact = contactValue ? normalizeContact(contactValue) : undefined;
      const response = await fetch('/api/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guestName: formState.guestName.trim(),
          contact: normalizedContact,
          inviteType: formState.inviteType,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Unable to create invite');
      }

      setFormState(defaultForm);
      showFlash('success', 'Invite created');
      if (data.invite) {
        setModalInvite(data.invite);
      }
      await fetchInvites();
    } catch (error) {
      showFlash('error', error instanceof Error ? error.message : 'Unable to create invite');
    } finally {
      setCreating(false);
    }
  }

  function handleCopy(text: string, label = 'Value') {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard
        .writeText(text)
        .then(() => showFlash('success', `${label} copied`))
        .catch(() => showFlash('error', 'Clipboard not available'));
    } else {
      window.prompt('Copy this value', text);
    }
  }

  function openInviteModal(invite: Invite) {
    setModalInvite(invite);
  }

  function closeModal() {
    setModalInvite(null);
  }

  const lookupInvite = useCallback(async (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) {
      setScannerError('Enter a code to look up');
      return;
    }
    try {
      setScannerError(null);
      setScannerMessage('Looking up invite...');
      const response = await fetch(`/api/invites/${normalized}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Invite not found');
      }
      setScannerInvite(data.invite);
      if (data.invite.remaining <= 0) {
        setScannerMessage('Invite already fully used');
      } else {
        setScannerMessage(`Invite ${normalized} ready`);
      }
    } catch (error) {
      setScannerInvite(null);
      setScannerMessage(null);
      setScannerError(error instanceof Error ? error.message : 'Unable to load invite');
    }
  }, []);

  const handleScan = useCallback(
    (value?: string) => {
      if (!value) return;
      const code = decodePayload(value);
      if (!code) return;
      setManualCode(code.toUpperCase());
      void lookupInvite(code);
    },
    [lookupInvite]
  );

  const handleScanResult = useCallback(
    (detectedCodes: DetectedCode[]) => {
      const value = detectedCodes?.[0]?.rawValue;
      if (!value) return;
      handleScan(value);
    },
    [handleScan]
  );

  async function redeemInvite(count: number) {
    if (!scannerInvite) return;
    try {
      setScannerError(null);
      setScannerMessage('Redeeming entry...');
      const response = await fetch('/api/invites/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: scannerInvite.code,
          count,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? 'Unable to redeem invite');
      }

      showFlash('success', `Admitted ${count} guest${count > 1 ? 's' : ''} for ${scannerInvite.guestName}`);
      resetScannerView();
      await fetchInvites();
    } catch (error) {
      setScannerError(error instanceof Error ? error.message : 'Unable to redeem invite');
      setScannerMessage(null);
    }
  }

  const screenTabs = useMemo(() => {
    const tabs: { id: ScreenId; label: string; helper: string }[] = [
      { id: 'create', label: 'Invite Creator', helper: 'Generate WhatsApp QR links' },
      { id: 'scanner', label: 'Gate Scanner', helper: 'Check guests in' },
      { id: 'vault', label: 'Invite Vault', helper: 'Manage issued passes' },
    ];
    if (currentUser.role === 'admin') {
      tabs.push({ id: 'approvals', label: 'Access Requests', helper: 'Review & approve sign-ups' });
    }
    return tabs;
  }, [currentUser.role]);

  useEffect(() => {
    if (!screenTabs.find((tab) => tab.id === activeScreen)) {
      setActiveScreen(screenTabs[0]?.id ?? 'create');
    }
  }, [screenTabs, activeScreen]);

  const totalRemaining = useMemo(
    () => invites.reduce((sum, invite) => sum + invite.remaining, 0),
    [invites]
  );

  const totalInvites = invites.length;

  return (
    <div className="min-h-screen bg-slate-950 pb-20">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-10 text-slate-50 md:px-8">
        <header className="space-y-4">
          <p className="text-sm uppercase tracking-[0.3em] text-slate-400">Event Control</p>
          <h1 className="text-4xl font-semibold leading-tight text-white">
            Secure gate scanner
          </h1>
          <div className="flex flex-wrap gap-4 text-sm text-slate-300">
            <span className="rounded-full border border-slate-700 px-4 py-1">
              {totalInvites} invites issued
            </span>
            <span className="rounded-full border border-slate-700 px-4 py-1">
              {totalRemaining} entries remaining
            </span>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-900/60 bg-slate-900/40 px-5 py-4 text-sm text-slate-300">
          <div>
            Signed in as <span className="font-semibold text-white">{currentUser.name}</span>{' '}
            <span className="rounded-full border border-slate-700 px-2 py-0.5 text-xs uppercase tracking-wide text-slate-400">
              {currentUser.role}
            </span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-slate-500"
          >
            Sign out
          </button>
        </div>

        <div className="flex flex-wrap gap-3">
        {screenTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveScreen(tab.id)}
            className={clsx(
              'flex-1 min-w-[160px] rounded-2xl border px-5 py-4 text-left transition sm:flex-none',
              activeScreen === tab.id
                ? 'border-sky-400 bg-sky-500/20 text-white'
                : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-600'
            )}
          >
            <p className="text-sm font-semibold">{tab.label}</p>
            <p className="text-xs text-slate-400">{tab.helper}</p>
          </button>
        ))}
      </div>

        {flash && (
          <div
            className={clsx(
              'rounded-xl border px-4 py-3 text-sm',
              flash.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
            )}
          >
            {flash.message}
          </div>
        )}

        <div className="space-y-6">
          {activeScreen === 'create' && (
            <section className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-[0_20px_80px_rgba(15,23,42,0.4)]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold text-white">Create invite</h2>
                <p className="text-sm text-slate-400">Send personalized QR codes for WhatsApp in seconds.</p>
              </div>
              <button
                type="button"
                className="rounded-full border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500"
                onClick={() => fetchInvites()}
              >
                Refresh list
              </button>
            </div>
            <form className="mt-6 space-y-5" onSubmit={handleCreateInvite}>
              <div>
                <label className="text-sm font-medium text-slate-300">Guest name</label>
                <input
                  className="mt-2 w-full rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                  placeholder="Amaresh Kapoor"
                  value={formState.guestName}
                  required
                  onChange={(event) =>
                    setFormState((prev) => ({ ...prev, guestName: event.target.value }))
                  }
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="text-sm font-medium text-slate-300">Contact (WhatsApp)</label>
                  <input
                    className="mt-2 w-full rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                    placeholder="+91 90000 00000"
                    value={formState.contact}
                    onChange={(event) => {
                      setFormState((prev) => ({ ...prev, contact: event.target.value }));
                      if (contactError) {
                        setContactError(null);
                      }
                    }}
                    onBlur={(event) => {
                      const message = validateContact(event.target.value);
                      setContactError(message);
                    }}
                  />
                  {contactError && (
                    <p className="mt-2 text-xs text-rose-300">{contactError}</p>
                  )}
                </div>
                <div>
                  <label className="text-sm font-medium text-slate-300">Invite type</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {inviteOptions.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className={clsx(
                          'flex-1 rounded-2xl border px-4 py-3 text-left transition',
                          formState.inviteType === option.value
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-600'
                        )}
                        onClick={() =>
                          setFormState((prev) => ({ ...prev, inviteType: option.value }))
                        }
                      >
                        <p className="text-sm font-semibold">{option.label}</p>
                        <p className="text-xs text-slate-400">{option.helper}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="submit"
                    disabled={creating || Boolean(contactError)}
                  className="flex items-center gap-2 rounded-2xl bg-white px-6 py-3 text-sm font-semibold text-slate-900 shadow-lg shadow-white/20 transition hover:translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {creating ? 'Creating...' : 'Create & generate QR'}
                </button>
              </div>
            </form>
          </section>
          )}

          {activeScreen === 'scanner' && (
            <section className="rounded-3xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-950 p-6 shadow-[0_20px_80px_rgba(2,6,23,0.65)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-semibold text-white">Gate scanner</h2>
                <p className="text-sm text-slate-400">
                  Scan guest QR or paste the invite code to admit party members.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerEnabled((prev) => !prev)}
                className="rounded-full border border-slate-700 px-4 py-2 text-xs uppercase tracking-wide text-slate-300 transition hover:border-slate-500"
              >
                {scannerEnabled ? 'Pause camera' : 'Resume camera'}
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-slate-800 bg-black/30 p-4">
              {scannerEnabled ? (
                <div className="overflow-hidden rounded-[1rem]">
                  <QrScanner
                    onScan={handleScanResult}
                    onError={(error) => {
                      console.warn('Scanner error', error);
                      setScannerInvite(null);
                      setScannerMessage(null);
                      const notAllowed = error instanceof Error && error.name === 'NotAllowedError';
                      if (notAllowed) {
                        setScannerError(
                          'Camera permission denied. Enable camera access in your browser settings and refresh.'
                        );
                        setScannerEnabled(false);
                      } else {
                        setScannerError('Scanner error detected. Try refreshing the page.');
                      }
                    }}
                    scanDelay={800}
                    sound={false}
                    constraints={{ facingMode: 'environment' }}
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-slate-500">
                  Scanner paused - resume to use device camera.
                </div>
              )}
            </div>

            <div className="mt-4 space-y-3">
              <label className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                Manual code entry
              </label>
              <div className="flex flex-wrap gap-3">
                <input
                  className="flex-1 rounded-2xl border border-slate-800 bg-black/30 px-4 py-3 text-base text-white outline-none focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
                  placeholder="Paste invite code"
                  value={manualCode}
                  onChange={(event) => setManualCode(event.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  className="rounded-2xl bg-sky-500/90 px-5 py-3 text-sm font-semibold text-white"
                  onClick={() => lookupInvite(manualCode)}
                >
                  Lookup invite
                </button>
                <button
                  type="button"
                  className="rounded-2xl border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500"
                  onClick={() => resetScannerView()}
                >
                  Clear screen
                </button>
              </div>
            </div>

              {scannerMessage && (
                <p
                  className={`mt-4 rounded-2xl px-4 py-3 text-sm ${
                    scannerInvite?.isExhausted
                      ? 'bg-rose-500/15 text-rose-200'
                      : 'bg-emerald-500/15 text-emerald-200'
                  }`}
                >
                  {scannerMessage}
                </p>
              )}
            {scannerError && (
              <p className="mt-4 rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
                {scannerError}
              </p>
            )}

            {scannerInvite && (
              <div className="mt-6 space-y-4 rounded-2xl border border-slate-800 bg-black/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm uppercase tracking-[0.2em] text-slate-500">Current guest</p>
                    <p className="text-xl font-semibold text-white">{scannerInvite.guestName}</p>
                  </div>
                  <span
                    className={clsx(
                      'rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-wide',
                      scannerInvite.isExhausted
                        ? 'bg-rose-500/20 text-rose-200'
                        : 'bg-emerald-500/20 text-emerald-200'
                    )}
                  >
                    {scannerInvite.remaining} remaining
                  </span>
                </div>
                <div className="text-sm text-slate-400">
                  Invite {scannerInvite.code} · {inviteTypeLabels[scannerInvite.inviteType]}
                </div>
                {scannerInvite.isExhausted && (
                  <p className="rounded-2xl bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
                    This invite has no remaining entries. Ask guest to contact the organizer.
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  {Array.from({ length: scannerInvite.remaining }, (_, index) => index + 1).map(
                    (count) => (
                      <button
                        key={count}
                        type="button"
                        className="flex-1 rounded-2xl border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm font-semibold text-white transition hover:border-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={scannerInvite.remaining < count}
                        onClick={() => redeemInvite(count)}
                      >
                        Admit {count}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    className="w-full rounded-2xl bg-emerald-500/80 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={scannerInvite.remaining === 0}
                    onClick={() => redeemInvite(scannerInvite.remaining)}
                  >
                    Admit full party ({scannerInvite.remaining})
                  </button>
                </div>
                <button
                  type="button"
                  className="w-full rounded-2xl border border-slate-700 px-4 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500"
                  onClick={() => resetScannerView()}
                >
                  Clear screen
                </button>
              </div>
            )}
            </section>
          )}

          {activeScreen === 'approvals' && currentUser.role === 'admin' && (
            <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-[0_20px_80px_rgba(15,23,42,0.4)]">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-semibold text-white">Pending access requests</h2>
                  <p className="text-sm text-slate-400">
                    Approve teammates and share the generated access code privately.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={fetchSignupRequests}
                  className="rounded-full border border-slate-700 px-4 py-2 text-xs uppercase tracking-wide text-slate-300 transition hover:border-slate-500"
                >
                  Refresh
                </button>
              </div>

              <div className="mt-6 space-y-4">
                {requestsLoading && (
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 px-4 py-6 text-center text-sm text-slate-400">
                    Loading requests...
                  </div>
                )}
                {!requestsLoading && requests.length === 0 && (
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/40 px-4 py-6 text-center text-sm text-slate-400">
                    No pending requests right now.
                  </div>
                )}
                {requests.map((request) => (
                  <div
                    key={request.id}
                    className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/40 px-4 py-4"
                  >
                    <div>
                      <p className="text-base font-semibold text-white">{request.name}</p>
                      {request.email && <p className="text-sm text-slate-400">{request.email}</p>}
                      {request.message && (
                        <p className="mt-2 text-sm text-slate-400">“{request.message}”</p>
                      )}
                      <p className="mt-1 text-xs uppercase tracking-widest text-slate-500">
                        Requested on {new Date(request.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={approvingId === request.id}
                      onClick={() => approveRequest(request.id)}
                      className="rounded-2xl bg-emerald-500/80 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {approvingId === request.id ? 'Approving...' : 'Approve & generate code'}
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {activeScreen === 'vault' && (
          <section className="rounded-3xl border border-slate-800 bg-slate-900/70 p-6 shadow-[0_20px_80px_rgba(15,23,42,0.4)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold text-white">Invite vault</h2>
              <p className="text-sm text-slate-400">
                Download QR codes and monitor entry usage in real time.
              </p>
            </div>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="min-w-full text-left text-sm text-slate-300">
              <thead className="text-xs uppercase tracking-widest text-slate-500">
                <tr>
                  <th className="py-3 pr-6 font-medium">Guest</th>
                  <th className="py-3 pr-6 font-medium">Type</th>
                  <th className="py-3 pr-6 font-medium">Code</th>
                  <th className="py-3 pr-6 font-medium">Remaining</th>
                  <th className="py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {loadingInvites && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Loading invites...
                    </td>
                  </tr>
                )}
                {!loadingInvites && invites.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No invites yet. Use the form above to create your first QR code.
                    </td>
                  </tr>
                )}
                {invites.map((invite) => (
                  <tr key={invite.id} className="transition hover:bg-slate-900/80">
                    <td className="py-4 pr-6">
                      <div className="font-semibold text-white">{invite.guestName}</div>
                      {invite.contact && <div className="text-xs text-slate-400">{invite.contact}</div>}
                    </td>
                    <td className="py-4 pr-6">{inviteTypeLabels[invite.inviteType]}</td>
                    <td className="py-4 pr-6 font-mono text-sm text-slate-200">{invite.code}</td>
                    <td className="py-4 pr-6">
                      <span
                        className={clsx(
                          'rounded-full px-3 py-1 text-xs font-semibold',
                          invite.isExhausted ? 'bg-rose-500/20 text-rose-200' : 'bg-emerald-500/15 text-emerald-200'
                        )}
                      >
                        {invite.remaining} left
                      </span>
                    </td>
                    <td className="py-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="rounded-full border border-slate-700 px-4 py-1 text-xs text-slate-200 transition hover:border-slate-500"
                          onClick={() => handleCopy(getQrLink(invite.code), 'QR link')}
                        >
                          Copy QR link
                        </button>
                        <button
                          type="button"
                          className="rounded-full border border-slate-700 px-4 py-1 text-xs text-slate-200 transition hover:border-slate-500"
                          onClick={() => handleCopy(invite.code, 'Invite code')}
                        >
                          Copy code
                        </button>
                        <button
                          type="button"
                          className="rounded-full bg-white/90 px-4 py-1 text-xs font-semibold text-slate-900 transition hover:bg-white"
                          onClick={() => openInviteModal(invite)}
                        >
                          View QR
                        </button>
                        <button
                          type="button"
                          disabled={deletingCode === invite.code}
                          className="rounded-full border border-rose-500/70 px-4 py-1 text-xs font-semibold text-rose-100 transition hover:border-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                          onClick={() => handleDeleteInvite(invite)}
                        >
                          {deletingCode === invite.code ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </section>
        )}
      </div>

      {modalInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4" onClick={closeModal}>
          <div
            className="max-w-md w-full rounded-3xl border border-slate-800 bg-slate-900 p-6 text-slate-100"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs uppercase tracking-[0.3em] text-slate-500">Shareable QR</p>
                <h3 className="text-2xl font-semibold text-white">{modalInvite.guestName}</h3>
                <p className="text-sm text-slate-400">
                  {inviteTypeLabels[modalInvite.inviteType]} · Code {modalInvite.code}
                </p>
              </div>
              <button
                type="button"
                className="text-sm text-slate-400 transition hover:text-white"
                onClick={closeModal}
              >
                Close
              </button>
            </div>
            <div className="mt-6 rounded-3xl bg-white p-4">
              <Image
                src={`/api/qr/${modalInvite.code}`}
                alt={`QR for ${modalInvite.guestName}`}
                width={512}
                height={512}
                className="h-auto w-full rounded-2xl bg-white"
              />
            </div>
            <div className="mt-4 space-y-2 text-sm text-slate-300">
              <button
                type="button"
                className="w-full rounded-2xl bg-sky-500/90 px-4 py-3 font-semibold text-white transition hover:bg-sky-500"
                onClick={() => handleCopy(getQrLink(modalInvite.code), 'QR link')}
              >
                Copy share link
              </button>
              <p className="text-xs text-slate-500">
                Send the link directly via WhatsApp or download by long-pressing the QR image on mobile.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


