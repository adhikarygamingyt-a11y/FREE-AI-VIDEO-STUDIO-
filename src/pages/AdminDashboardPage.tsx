import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DeveloperBranding } from '../components/DeveloperBranding';
import {
  DEFAULT_DURATION_CREDIT_TIERS,
  DURATION_PRESETS_SECONDS,
  formatDurationLabel,
  formatModelStatusLabel,
  formatProviderStatusLabel,
  formatRetryAfterLabel,
  isModelSelectableForGeneration,
  MAX_VIDEO_DURATION_SECONDS,
  OWNER_STATUS_BADGE,
} from '../utils/studioLogic';
import type {
  AiModelConfig,
  BrandingStyle,
  ContactMessageRecord,
  GenerationLogRecord,
  GenerationQueueRecord,
  ModelProviderConfig,
  ModerationEventRecord,
  SystemSettings,
  UserCredits,
  UserRecord,
} from '../types/studio';

interface AdminUserRow extends UserRecord {
  credits: UserCredits | null;
}

interface AdminOverviewResponse {
  stats: {
    registeredUsers: number;
    activeUsers: number;
    totalGeneratedVideos: number;
    totalGeneratedImages?: number;
    totalAudioTracks?: number;
    totalCharacters?: number;
    dailyGenerations: number;
    failedGenerations: number;
    queuedJobs: number;
  };
  users: AdminUserRow[];
  models: AiModelConfig[];
  providers: ModelProviderConfig[];
  settings: SystemSettings;
  queue: GenerationQueueRecord[];
  logs: GenerationLogRecord[];
  admins: { uid: string; email: string; displayName: string; addedAt: string }[];
  contactMessages: ContactMessageRecord[];
  moderationEvents?: ModerationEventRecord[];
  storageStats?: {
    videos: { files: number; bytes: number };
    images: { files: number; bytes: number };
    audio: { files: number; bytes: number };
    totalBytes: number;
    totalMb: number;
  };
  systemHealth: {
    uptimeSeconds: number;
    memoryMb: number;
    storageReady: boolean;
    timestamp: string;
  };
}

type AdminTab = 'overview' | 'models' | 'settings' | 'users' | 'queue' | 'logs';

export function AdminDashboardPage() {
  const { firebaseUser, isAdmin, isOwner, getIdToken, refreshCatalog, showToast, openAuthModal } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editable settings form state
  const [settingsDraft, setSettingsDraft] = useState<SystemSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // User search filter
  const [userSearch, setUserSearch] = useState('');

  // Credit adjustment modal/inline state
  const [creditTargetUid, setCreditTargetUid] = useState<string>('');
  const [creditDelta, setCreditDelta] = useState<number>(10);
  const [creditReason, setCreditReason] = useState<string>('Admin grant');

  // Add admin form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [pruningStorage, setPruningStorage] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!firebaseUser || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load admin overview.');
        return;
      }
      setOverview(data);
      setSettingsDraft(data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach admin API.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, getIdToken, isAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!firebaseUser) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <Shield className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">Administrator Access Required</h1>
        <p className="text-sm text-zinc-400">
          Please sign in with an authorized administrator account to access the Admin Dashboard.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400"
        >
          Sign In
        </button>
        <DeveloperBranding variant="admin" forceShow className="pt-4" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 py-20 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-red-400 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-white">403 — Access Denied</h1>
        <p className="text-sm text-zinc-400">
          Your account ({firebaseUser.email}) does not have administrator privileges.
        </p>
        <DeveloperBranding variant="admin" forceShow className="pt-4" />
      </div>
    );
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(settingsDraft),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to save settings.', 'error');
        return;
      }
      showToast('System settings and credit rules updated.', 'success');
      await refreshCatalog();
      await loadOverview();
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleModel = async (model: AiModelConfig) => {
    if (model.requiresBilling) {
      showToast('Paid/billing models are locked disabled under Free-Only Mode.', 'error');
      return;
    }
    const token = await getIdToken();
    const res = await fetch(`/api/admin/models/${model.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled: !model.enabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Unable to update model.', 'error');
      return;
    }
    showToast(`${model.name} ${!model.enabled ? 'enabled' : 'disabled'}.`, 'success');
    await refreshCatalog();
    await loadOverview();
  };

  const handleToggleProvider = async (provider: ModelProviderConfig) => {
    if (provider.requiresBilling) {
      showToast('Billing-required providers are locked disabled under Free-Only Mode.', 'error');
      return;
    }
    const token = await getIdToken();
    const res = await fetch(`/api/admin/providers/${provider.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled: !provider.enabled }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Unable to update provider.', 'error');
      return;
    }
    showToast(`${provider.name} ${!provider.enabled ? 'enabled' : 'disabled'}.`, 'success');
    await refreshCatalog();
    await loadOverview();
  };

  const handleUpdateProviderQuota = async (provider: ModelProviderConfig, quotaLimitDaily: number) => {
    const token = await getIdToken();
    const res = await fetch(`/api/admin/providers/${provider.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ quotaLimitDaily }),
    });
    if (res.ok) {
      showToast(`Updated daily quota limit for ${provider.name}.`, 'success');
      await loadOverview();
    }
  };

  const handleProbeProvider = async (providerId: string) => {
    const token = await getIdToken();
    const res = await fetch(`/api/admin/providers/${providerId}/probe`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.probe?.message || 'Health probe complete.', data.probe?.operational ? 'success' : 'info');
      await refreshCatalog();
      await loadOverview();
    }
  };

  const handleAdjustCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditTargetUid) return;
    const token = await getIdToken();
    const res = await fetch(`/api/admin/users/${creditTargetUid}/credits`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ delta: Number(creditDelta), reason: creditReason }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Credit update failed.', 'error');
      return;
    }
    showToast('User credit balance updated.', 'success');
    setCreditTargetUid('');
    await loadOverview();
  };

  const handleUserStatusChange = async (uid: string, status: 'active' | 'suspended' | 'banned') => {
    const token = await getIdToken();
    const res = await fetch(`/api/admin/users/${uid}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      showToast(`Account status set to ${status}.`, 'info');
      await loadOverview();
    }
  };

  const handleQueueAction = async (queueId: string, action: 'retry' | 'cancel') => {
    const token = await getIdToken();
    const res = await fetch(`/api/admin/queue/${queueId}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      showToast(`Queue job ${action === 'retry' ? 're-queued' : 'cancelled'}.`, 'info');
      await loadOverview();
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = await getIdToken();
    const res = await fetch('/api/admin/admins', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ uid: newAdminUid, email: newAdminEmail }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Failed to add administrator.', 'error');
      return;
    }
    setNewAdminUid('');
    setNewAdminEmail('');
    showToast('Administrator authorized.', 'success');
    await loadOverview();
  };

  const handleRemoveAdmin = async (uid: string) => {
    const token = await getIdToken();
    const res = await fetch(`/api/admin/admins/${uid}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      showToast('Administrator removed.', 'info');
      await loadOverview();
    }
  };

  const handlePruneStorage = async () => {
    setPruningStorage(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/admin/storage/prune', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(
          `Pruned ${data.removedFiles ?? 0} orphaned media file(s). Total storage: ${data.storage?.totalMb ?? 0} MB.`,
          'info'
        );
        await loadOverview();
      }
    } finally {
      setPruningStorage(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Persistent Admin Header + Mandatory Developer Branding */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Admin Control Console
            </h1>
            {isOwner && (
              <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-[11px] font-mono font-semibold text-amber-300">
                {OWNER_STATUS_BADGE}
              </span>
            )}
            <DeveloperBranding variant="admin" forceShow />
          </div>
          <p className="text-xs sm:text-sm text-zinc-400">
            Manage AI video models, provider quotas, duration &amp; credit rules, daily free limits,
            user credits, queues, and platform settings.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadOverview()}
          className="px-4 py-2 rounded-lg border border-white/15 bg-[#12141A] text-xs font-medium text-zinc-200 hover:bg-white/5 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#12141A] border border-white/10">
        {(
          [
            { id: 'overview', label: 'Overview & Health', icon: Activity },
            { id: 'models', label: 'AI Models & Providers', icon: Cpu },
            { id: 'settings', label: 'Credits, Limits & Branding', icon: Sliders },
            { id: 'users', label: 'Users & Admins', icon: Users },
            { id: 'queue', label: 'Generation Queue', icon: RefreshCw },
            { id: 'logs', label: 'Errors, Logs & Messages', icon: AlertTriangle },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-amber-500 text-zinc-950 font-semibold'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading || !overview ? (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-xl bg-[#12141A] border border-white/10 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Registered Users', val: overview.stats.registeredUsers },
                  { label: 'Active Users', val: overview.stats.activeUsers },
                  { label: 'Total Videos', val: overview.stats.totalGeneratedVideos },
                  { label: 'Daily Generations', val: overview.stats.dailyGenerations },
                  { label: 'Failed Generations', val: overview.stats.failedGenerations },
                  { label: 'Queue Depth', val: overview.stats.queuedJobs },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1"
                  >
                    <p className="text-xs text-zinc-400">{kpi.label}</p>
                    <p className="font-display text-2xl font-bold text-white tabular-nums">
                      {kpi.val}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">System Health</h2>
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <dt className="text-zinc-400">Server Uptime</dt>
                      <dd className="font-mono text-white tabular-nums mt-0.5">
                        {overview.systemHealth.uptimeSeconds}s
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-400">Memory Usage (RSS)</dt>
                      <dd className="font-mono text-white tabular-nums mt-0.5">
                        {overview.systemHealth.memoryMb} MB
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-400">Video Object Storage</dt>
                      <dd className="text-emerald-400 font-medium mt-0.5">
                        {overview.systemHealth.storageReady ? 'Ready' : 'Unavailable'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-400">Maintenance Mode</dt>
                      <dd
                        className={`font-medium mt-0.5 ${
                          overview.settings.maintenanceMode ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      >
                        {overview.settings.maintenanceMode ? 'Active' : 'Nominal'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-zinc-400">Free-Only Policy</dt>
                      <dd className="text-emerald-400 font-medium mt-0.5">
                        {overview.settings.freeOnlyMode !== false
                          ? 'Active (Zero Billing)'
                          : 'Standard'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">Provider Quota Snapshot</h2>
                  <div className="space-y-2.5">
                    {overview.providers.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between text-xs border-b border-white/5 pb-2 last:border-b-0 last:pb-0"
                      >
                        <div>
                          <p className="font-medium text-white">{p.name}</p>
                          <p className="text-zinc-400">
                            {formatProviderStatusLabel(p.status)}
                            {formatRetryAfterLabel(p.retryAfterSeconds)
                              ? ` · ${formatRetryAfterLabel(p.retryAfterSeconds)}`
                              : ''}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-zinc-200">
                          {p.quotaUsedToday} / {p.quotaLimitDaily} today
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {overview.storageStats && (
                <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-amber-400" />
                      <span>Media Storage Footprint</span>
                    </h2>
                    <p className="text-xs text-zinc-400 font-mono tabular-nums">
                      Videos: {overview.storageStats.videos.files} · Images: {overview.storageStats.images.files} · Audio: {overview.storageStats.audio.files} · Total: {overview.storageStats.totalMb} MB
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={pruningStorage}
                    onClick={handlePruneStorage}
                    className="px-4 py-2 rounded-lg border border-white/15 bg-[#090A0D] text-xs font-medium text-zinc-200 hover:bg-white/5 disabled:opacity-50 shrink-0"
                  >
                    {pruningStorage ? 'Pruning...' : 'Prune Orphaned Media'}
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'models' && (
            <div className="space-y-8">
              {/* Providers */}
              <section className="space-y-4">
                <h2 className="font-display text-lg font-semibold text-white">
                  Model Providers &amp; API Quotas
                </h2>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {overview.providers.map((provider) => (
                    <div
                      key={provider.id}
                      className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-semibold text-white">{provider.name}</h3>
                            <span
                              className={`text-[10px] font-semibold uppercase tracking-wide ${
                                provider.isFree && !provider.requiresBilling
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                              }`}
                            >
                              {provider.isFree && !provider.requiresBilling ? 'Free' : 'Paid'}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5">{provider.configHint}</p>
                        </div>
                        <button
                          type="button"
                          disabled={provider.requiresBilling}
                          onClick={() => handleToggleProvider(provider)}
                          className={`px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
                            provider.enabled
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-zinc-800 text-zinc-400 border border-white/10'
                          }`}
                        >
                          {provider.requiresBilling
                            ? 'Locked Disabled'
                            : provider.enabled
                            ? 'Enabled'
                            : 'Disabled'}
                        </button>
                      </div>

                      <div className="text-xs space-y-2">
                        <div className="flex justify-between gap-2">
                          <span className="text-zinc-400">Status</span>
                          <span className="font-medium text-white text-right">
                            {formatProviderStatusLabel(provider.status)}
                            {formatRetryAfterLabel(provider.retryAfterSeconds)
                              ? ` (${formatRetryAfterLabel(provider.retryAfterSeconds)})`
                              : ''}
                          </span>
                        </div>
                        <div className="flex justify-between items-center gap-2">
                          <label
                            htmlFor={`quota-${provider.id}`}
                            className="text-zinc-400"
                          >
                            Daily Quota Cap
                          </label>
                          <input
                            id={`quota-${provider.id}`}
                            type="number"
                            min={0}
                            defaultValue={provider.quotaLimitDaily}
                            onBlur={(e) =>
                              handleUpdateProviderQuota(provider, Number(e.target.value))
                            }
                            className="w-24 rounded bg-[#090A0D] border border-white/10 px-2 py-1 text-right font-mono text-white tabular-nums"
                          />
                        </div>
                        <div className="flex justify-between">
                          <span className="text-zinc-400">Used Today</span>
                          <span className="font-mono text-zinc-200 tabular-nums">
                            {provider.quotaUsedToday}
                          </span>
                        </div>
                        {provider.lastError && (
                          <p className="p-2 rounded bg-red-500/10 border border-red-500/20 text-[11px] text-red-200">
                            Last Error: {provider.lastError}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleProbeProvider(provider.id)}
                        className="w-full py-2 rounded-lg border border-white/15 text-xs font-medium text-zinc-200 hover:bg-white/5"
                      >
                        Test / Reset Provider Quota
                      </button>
                    </div>
                  ))}
                </div>
              </section>

              {/* Models */}
              <section className="space-y-4">
                <h2 className="font-display text-lg font-semibold text-white">
                  AI Video Models Registry
                </h2>
                <div className="rounded-xl border border-white/10 bg-[#12141A] overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-zinc-400 text-xs">
                        <th className="py-3 px-4 font-medium">Model</th>
                        <th className="py-3 px-4 font-medium">Capabilities</th>
                        <th className="py-3 px-4 font-medium">Effective Status</th>
                        <th className="py-3 px-4 font-medium text-right">Availability Control</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {overview.models.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-white">{m.name}</p>
                            <p className="text-xs text-zinc-400">{m.configRequirement}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-zinc-300">
                            {m.maxResolution} max ·{' '}
                            {m.supportsTextToVideo ? 'T2V' : ''}
                            {m.supportsTextToVideo && m.supportsImageToVideo ? ' + ' : ''}
                            {m.supportsImageToVideo ? 'I2V' : ''}
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <span
                              className={
                                isModelSelectableForGeneration(m.status)
                                  ? 'text-emerald-400 font-medium'
                                  : m.requiresBilling
                                  ? 'text-red-400 font-medium'
                                  : 'text-amber-400 font-medium'
                              }
                            >
                              {formatModelStatusLabel(m.status)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              disabled={m.requiresBilling}
                              onClick={() => handleToggleModel(m)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 disabled:cursor-not-allowed ${
                                m.enabled
                                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-zinc-800 text-zinc-400 border border-white/10'
                              }`}
                            >
                              {m.requiresBilling
                                ? 'Locked Disabled'
                                : m.enabled
                                ? 'Enabled'
                                : 'Disabled'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {tab === 'settings' && settingsDraft && (
            <form
              onSubmit={handleSaveSettings}
              className="rounded-2xl border border-white/10 bg-[#12141A] p-6 space-y-8 max-w-4xl"
            >
              <div className="space-y-1">
                <h2 className="font-display text-lg font-semibold text-white">
                  Free Credit Rules, Daily Limits &amp; Branding
                </h2>
                <p className="text-xs text-zinc-400">
                  Changes apply immediately across the Studio, Free Plan page, and backend credit checks.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="set-new-credits"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    New User Free Credits
                  </label>
                  <input
                    id="set-new-credits"
                    type="number"
                    min={0}
                    value={settingsDraft.newUserFreeCredits}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        newUserFreeCredits: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-daily-bonus"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Daily Login Bonus Credits
                  </label>
                  <input
                    id="set-daily-bonus"
                    type="number"
                    min={0}
                    value={settingsDraft.dailyLoginBonusCredits}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        dailyLoginBonusCredits: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-720-cost"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    720p HD Base Multiplier
                  </label>
                  <input
                    id="set-720-cost"
                    type="number"
                    min={0}
                    value={settingsDraft.cost720p}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        cost720p: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-1080-cost"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    1080p Full HD Base Multiplier
                  </label>
                  <input
                    id="set-1080-cost"
                    type="number"
                    min={0}
                    value={settingsDraft.cost1080p}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        cost1080p: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-daily-max"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Max Daily Generations Per User
                  </label>
                  <input
                    id="set-daily-max"
                    type="number"
                    min={0}
                    value={settingsDraft.maxDailyGenerations}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        maxDailyGenerations: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="set-branding-style"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Developer Branding Style
                  </label>
                  <select
                    id="set-branding-style"
                    value={settingsDraft.developerBrandingStyle}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        developerBrandingStyle: e.target.value as BrandingStyle,
                      })
                    }
                    className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white"
                  >
                    <option value="gradient">Amber Shimmer Gradient</option>
                    <option value="signature">Display Signature</option>
                    <option value="minimal">Minimal Monochrome</option>
                  </select>
                </div>
              </div>

              {/* VIDEO DURATION & CREDIT SETTINGS */}
              <div className="space-y-5 pt-4 border-t border-white/10">
                <div className="space-y-1">
                  <h3 className="font-display text-base font-semibold text-white uppercase tracking-wide">
                    VIDEO DURATION &amp; CREDIT SETTINGS
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Configure duration-based credit tiers, toggle allowed duration presets, set
                    maximum duration limits for standard users, and configure per-model credit
                    surcharges.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="set-max-short-dur"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Standard Max Video Duration (seconds, 1–1250)
                    </label>
                    <input
                      id="set-max-short-dur"
                      type="number"
                      min={1}
                      max={MAX_VIDEO_DURATION_SECONDS}
                      value={settingsDraft.maxVideoDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          maxVideoDurationSeconds: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="set-max-long-dur"
                      className="block text-xs font-medium text-zinc-300 mb-1.5"
                    >
                      Long-Form Multi-Scene Cap (seconds, 1–1250)
                    </label>
                    <input
                      id="set-max-long-dur"
                      type="number"
                      min={1}
                      max={MAX_VIDEO_DURATION_SECONDS}
                      value={settingsDraft.maxLongVideoDurationSeconds ?? MAX_VIDEO_DURATION_SECONDS}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          maxLongVideoDurationSeconds: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono tabular-nums"
                    />
                  </div>
                </div>

                {/* Duration Preset Checkboxes */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Enabled Studio Duration Presets
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {DURATION_PRESETS_SECONDS.map((sec) => {
                      const activeList =
                        settingsDraft.enabledDurationPresets &&
                        settingsDraft.enabledDurationPresets.length > 0
                          ? settingsDraft.enabledDurationPresets
                          : [...DURATION_PRESETS_SECONDS];
                      const isChecked = activeList.includes(sec);
                      return (
                        <label
                          key={sec}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono cursor-pointer ${
                            isChecked
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              : 'bg-[#090A0D] border-white/10 text-zinc-400'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? Array.from(new Set([...activeList, sec])).sort((a, b) => a - b)
                                : activeList.filter((v) => v !== sec);
                              if (next.length > 0) {
                                setSettingsDraft({
                                  ...settingsDraft,
                                  enabledDurationPresets: next,
                                });
                              }
                            }}
                            className="w-3.5 h-3.5 accent-amber-500"
                          />
                          <span>{formatDurationLabel(sec)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Duration Credit Tiers Grid */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Duration Credit Cost Schedule (Credits per Generation Tier)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {(settingsDraft.durationCreditTiers &&
                    settingsDraft.durationCreditTiers.length > 0
                      ? settingsDraft.durationCreditTiers
                      : DEFAULT_DURATION_CREDIT_TIERS
                    ).map((tier, idx) => (
                      <div
                        key={tier.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2"
                      >
                        <label htmlFor={`tier-${tier.id}`} className="text-xs text-zinc-300">
                          {tier.label}
                        </label>
                        <input
                          id={`tier-${tier.id}`}
                          type="number"
                          min={0}
                          max={50000}
                          value={tier.credits}
                          onChange={(e) => {
                            const baseTiers =
                              settingsDraft.durationCreditTiers &&
                              settingsDraft.durationCreditTiers.length > 0
                                ? [...settingsDraft.durationCreditTiers]
                                : DEFAULT_DURATION_CREDIT_TIERS.map((t) => ({ ...t }));
                            baseTiers[idx] = {
                              ...baseTiers[idx],
                              credits: Number(e.target.value),
                            };
                            setSettingsDraft({
                              ...settingsDraft,
                              durationCreditTiers: baseTiers,
                            });
                          }}
                          className="w-20 rounded bg-[#12141A] border border-white/10 px-2 py-1 text-right text-xs font-mono text-amber-400 tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Per-Model Credit Surcharges */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-zinc-300">
                    Per-Model Credit Surcharges (Optional Extra Credits)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {overview.models
                      .filter((m) => !m.requiresBilling)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2"
                        >
                          <label htmlFor={`surcharge-${m.id}`} className="text-xs text-zinc-300">
                            {m.name}
                          </label>
                          <input
                            id={`surcharge-${m.id}`}
                            type="number"
                            min={0}
                            max={1000}
                            value={settingsDraft.modelCreditSurcharges?.[m.id] ?? 0}
                            onChange={(e) =>
                              setSettingsDraft({
                                ...settingsDraft,
                                modelCreditSurcharges: {
                                  ...(settingsDraft.modelCreditSurcharges ?? {}),
                                  [m.id]: Number(e.target.value),
                                },
                              })
                            }
                            className="w-20 rounded bg-[#12141A] border border-white/10 px-2 py-1 text-right text-xs font-mono text-white tabular-nums"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-white/10">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.developerBrandingEnabled}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        developerBrandingEnabled: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span className="text-sm text-zinc-200">
                    Show public developer branding (&ldquo;WEBSITE MADE BY ABIR ADHIKARY&rdquo;)
                  </span>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settingsDraft.maintenanceMode}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        maintenanceMode: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span className="text-sm text-amber-200">
                    Enable Maintenance Mode (pauses regular user generations; Owner retains access)
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 inline-flex items-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{savingSettings ? 'Saving...' : 'Save Configuration'}</span>
              </button>
            </form>
          )}

          {tab === 'users' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search users by name, email, or UID..."
                    aria-label="Search registered users"
                    className="w-full rounded-lg bg-[#12141A] border border-white/10 pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <span className="text-xs text-zinc-400 tabular-nums">
                  {overview.users.length} total user{overview.users.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#12141A] overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400 text-xs">
                      <th className="py-3 px-4 font-medium">User</th>
                      <th className="py-3 px-4 font-medium">Role &amp; Status</th>
                      <th className="py-3 px-4 font-medium">Credits</th>
                      <th className="py-3 px-4 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {overview.users
                      .filter((u) => {
                        const q = userSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          u.displayName.toLowerCase().includes(q) ||
                          u.email.toLowerCase().includes(q) ||
                          u.uid.toLowerCase().includes(q)
                        );
                      })
                      .map((u) => (
                        <tr key={u.uid}>
                          <td className="py-3.5 px-4">
                            <p className="font-semibold text-white">{u.displayName}</p>
                            <p className="text-xs text-zinc-400">{u.email}</p>
                            <p className="text-[11px] font-mono text-zinc-500">{u.uid}</p>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <span className="text-zinc-200 font-medium">
                              {u.isOwner ? 'OWNER' : u.role}
                            </span>{' '}
                            ·{' '}
                            <span
                              className={
                                u.accountStatus === 'active'
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                              }
                            >
                              {u.accountStatus}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums text-amber-400">
                            {u.isOwner ? (
                              <span className="text-amber-300">{OWNER_STATUS_BADGE}</span>
                            ) : u.role === 'admin' ? (
                              <span className="text-emerald-400">Admin · Unlimited</span>
                            ) : (
                              <>
                                {u.credits?.balance ?? 0} cr
                                {(u.credits?.reservedCredits ?? 0) > 0 && (
                                  <span className="text-zinc-400 text-[11px] block">
                                    ({u.credits?.reservedCredits} reserved)
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setCreditTargetUid(u.uid)}
                                className="px-2.5 py-1 rounded bg-white/10 text-xs text-white hover:bg-white/15"
                              >
                                Adjust Credits
                              </button>
                              {!u.isOwner && u.accountStatus !== 'suspended' && (
                                <button
                                  type="button"
                                  onClick={() => handleUserStatusChange(u.uid, 'suspended')}
                                  className="px-2.5 py-1 rounded bg-amber-500/15 text-xs text-amber-300"
                                >
                                  Suspend
                                </button>
                              )}
                              {!u.isOwner && u.accountStatus !== 'banned' && (
                                <button
                                  type="button"
                                  onClick={() => handleUserStatusChange(u.uid, 'banned')}
                                  className="px-2.5 py-1 rounded bg-red-500/15 text-xs text-red-300"
                                >
                                  Ban
                                </button>
                              )}
                              {u.accountStatus !== 'active' && (
                                <button
                                  type="button"
                                  onClick={() => handleUserStatusChange(u.uid, 'active')}
                                  className="px-2.5 py-1 rounded bg-emerald-500/15 text-xs text-emerald-300"
                                >
                                  Activate
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>

              {creditTargetUid && (
                <form
                  onSubmit={handleAdjustCredits}
                  className="rounded-xl border border-amber-500/30 bg-[#12141A] p-5 space-y-4 max-w-md"
                >
                  <h3 className="text-sm font-semibold text-white">
                    Adjust Credits for <span className="font-mono text-amber-400">{creditTargetUid}</span>
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="adj-delta" className="block text-xs text-zinc-400 mb-1">
                        Delta (+ or -)
                      </label>
                      <input
                        id="adj-delta"
                        type="number"
                        value={creditDelta}
                        onChange={(e) => setCreditDelta(Number(e.target.value))}
                        className="w-full rounded bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="adj-reason" className="block text-xs text-zinc-400 mb-1">
                        Reason
                      </label>
                      <input
                        id="adj-reason"
                        type="text"
                        value={creditReason}
                        onChange={(e) => setCreditReason(e.target.value)}
                        className="w-full rounded bg-[#090A0D] border border-white/10 px-3 py-2 text-sm text-white"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs"
                    >
                      Apply Adjustment
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreditTargetUid('')}
                      className="px-4 py-2 rounded-lg bg-white/10 text-xs text-zinc-300"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {/* Authorized Admins Registry */}
              <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-4">
                <h2 className="text-sm font-semibold text-white">Authorized Administrators</h2>
                <form onSubmit={handleAddAdmin} className="flex flex-wrap gap-3">
                  <input
                    type="text"
                    placeholder="Firebase User UID"
                    value={newAdminUid}
                    onChange={(e) => setNewAdminUid(e.target.value)}
                    className="rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white font-mono"
                  />
                  <input
                    type="email"
                    placeholder="Admin Email"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    className="rounded-lg bg-[#090A0D] border border-white/10 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs"
                  >
                    Grant Admin Access
                  </button>
                </form>

                {overview.admins.length > 0 && (
                  <div className="divide-y divide-white/5 text-xs">
                    {overview.admins.map((a) => (
                      <div key={a.uid} className="py-2 flex items-center justify-between">
                        <span>
                          {a.email} (<span className="font-mono text-zinc-400">{a.uid}</span>)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveAdmin(a.uid)}
                          className="text-red-400 hover:underline"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'queue' && (
            <div className="rounded-xl border border-white/10 bg-[#12141A] overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-zinc-400 text-xs">
                    <th className="py-3 px-4 font-medium">Queue / Generation ID</th>
                    <th className="py-3 px-4 font-medium">Model</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {overview.queue.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-zinc-500">
                        No queue history yet.
                      </td>
                    </tr>
                  ) : (
                    overview.queue.map((q) => (
                      <tr key={q.id}>
                        <td className="py-3 px-4 font-mono text-xs text-zinc-200">
                          {q.generationId}
                        </td>
                        <td className="py-3 px-4 text-xs text-zinc-300">{q.modelId}</td>
                        <td className="py-3 px-4 text-xs text-amber-400">{q.status}</td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {q.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => handleQueueAction(q.id, 'retry')}
                              className="px-2.5 py-1 rounded bg-white/10 text-xs text-white"
                            >
                              Retry
                            </button>
                          )}
                          {(q.status === 'queued' || q.status === 'processing') && (
                            <button
                              type="button"
                              onClick={() => handleQueueAction(q.id, 'cancel')}
                              className="px-2.5 py-1 rounded bg-red-500/15 text-xs text-red-300"
                            >
                              Cancel &amp; Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'logs' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">Generation &amp; Provider Logs</h2>
                  {overview.logs.length === 0 ? (
                    <p className="text-xs text-zinc-500">No logs recorded yet.</p>
                  ) : (
                    <div className="max-h-96 overflow-y-auto divide-y divide-white/5 text-xs">
                      {overview.logs.map((log) => (
                        <div key={log.id} className="py-2.5 space-y-0.5">
                          <div className="flex items-center justify-between">
                            <span
                              className={
                                log.level === 'error'
                                  ? 'text-red-400 font-semibold'
                                  : log.level === 'warn'
                                  ? 'text-amber-400 font-semibold'
                                  : 'text-zinc-400 font-semibold'
                              }
                            >
                              {log.level.toUpperCase()} {log.modelId ? `· ${log.modelId}` : ''}
                            </span>
                            <span className="font-mono text-zinc-500 tabular-nums">
                              {new Date(log.createdAt).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-zinc-200">{log.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">Contact Us Inquiries</h2>
                  {overview.contactMessages.length === 0 ? (
                    <p className="text-xs text-zinc-500">No contact submissions yet.</p>
                  ) : (
                    <div className="max-h-96 overflow-y-auto divide-y divide-white/5 text-xs">
                      {overview.contactMessages.map((msg) => (
                        <div key={msg.id} className="py-3 space-y-1">
                          <div className="flex justify-between">
                            <span className="font-semibold text-white">{msg.subject}</span>
                            <span className="text-zinc-500">{msg.email}</span>
                          </div>
                          <p className="text-zinc-300">{msg.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Content Safety &amp; Moderation Events</h2>
                {!overview.moderationEvents || overview.moderationEvents.length === 0 ? (
                  <p className="text-xs text-zinc-500">No moderation blocks recorded.</p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-white/5 text-xs">
                    {overview.moderationEvents.map((ev) => (
                      <div key={ev.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-red-300 font-medium">
                            [{ev.surface}] {ev.category} — {ev.reason}
                          </p>
                          <p className="text-zinc-400 truncate">{ev.promptSnippet}</p>
                        </div>
                        <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                          {new Date(ev.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
