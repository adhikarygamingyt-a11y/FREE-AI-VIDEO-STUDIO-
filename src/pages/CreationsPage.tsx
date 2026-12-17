import { useState } from 'react';
import { Download, Film, Info, Trash2, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AppRoute, VideoGenerationRecord } from '../types/studio';
import { formatDurationLabel, OWNER_STATUS_BADGE } from '../utils/studioLogic';

interface CreationsPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function CreationsPage({ onNavigate }: CreationsPageProps) {
  const {
    firebaseUser,
    isAdmin,
    isOwner,
    credits,
    generations,
    queue,
    logs,
    transactions,
    openAuthModal,
    getIdToken,
    refreshDashboard,
    showToast,
  } = useAuth();

  const [filterStatus, setFilterStatus] = useState<'all' | 'completed' | 'failed' | 'active'>('all');
  const [selectedDetails, setSelectedDetails] = useState<VideoGenerationRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [brokenVideoIds, setBrokenVideoIds] = useState<Record<string, boolean>>({});

  if (!firebaseUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center space-y-5">
        <Film className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="font-display text-3xl font-bold text-white">My Creations Dashboard</h1>
        <p className="text-sm text-zinc-400">
          Sign in to inspect your credit balance, active queue progress, recent activity, and MP4
          downloads.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login')}
          className="px-6 py-3 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-sm hover:bg-amber-400 transition-colors"
        >
          Sign In to View Dashboard
        </button>
      </div>
    );
  }

  const completedCount = generations.filter((g) => g.status === 'completed').length;
  const failedCount = generations.filter((g) => g.status === 'failed').length;
  const downloadedVideos = generations.filter((g) => (g.downloadCount ?? 0) > 0);

  const filteredGenerations = generations.filter((g) => {
    if (filterStatus === 'completed') return g.status === 'completed';
    if (filterStatus === 'failed') return g.status === 'failed';
    if (filterStatus === 'active') return g.status === 'queued' || g.status === 'processing';
    return true;
  });

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const token = await getIdToken();
      const res = await fetch(`/api/generations/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || 'Unable to delete video.', 'error');
        return;
      }
      showToast('Video removed from your library.', 'info');
      await refreshDashboard();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Creator Dashboard &amp; My Creations
            </h1>
            {isOwner && (
              <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-500/35 text-[11px] font-mono font-semibold text-amber-300">
                {OWNER_STATUS_BADGE}
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-400">
            Track free credits, asynchronous queue jobs, failure refunds, and generated MP4 clips.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('studio')}
          className="px-4 py-2.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs sm:text-sm hover:bg-amber-400 whitespace-nowrap shrink-0"
        >
          + New Video Generation
        </button>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">
            {isOwner || isAdmin ? 'Owner Access' : 'Available Credits'}
          </p>
          <p className="font-display text-2xl font-bold text-amber-400 tabular-nums">
            {isOwner || isAdmin ? 'Unlimited' : credits?.balance ?? 0}
          </p>
          {!(isOwner || isAdmin) && (credits?.reservedCredits ?? 0) > 0 && (
            <p className="text-[11px] text-zinc-400 tabular-nums">
              {credits?.reservedCredits} reserved in queue
            </p>
          )}
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Daily Remaining</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {isOwner || isAdmin ? 'Unlimited' : credits?.dailyRemaining ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Total Videos</p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">
            {generations.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1">
          <p className="text-xs text-zinc-400">Completed / Active Queue</p>
          <p className="font-display text-2xl font-bold text-emerald-400 tabular-nums">
            {completedCount} / {queue.length}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#12141A] p-4 space-y-1 col-span-2 lg:col-span-1">
          <p className="text-xs text-zinc-400">Failed (Refunded)</p>
          <p className="font-display text-2xl font-bold text-red-400 tabular-nums">
            {failedCount}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex p-1 rounded-lg bg-[#12141A] border border-white/10">
          {(['all', 'completed', 'active', 'failed'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilterStatus(status)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                filterStatus === status
                  ? 'bg-[#1F232E] text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {status === 'active' ? 'In Queue' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Creations Gallery */}
      {filteredGenerations.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#12141A] p-12 text-center space-y-3">
          <Film className="w-8 h-8 text-zinc-500 mx-auto" />
          <h2 className="text-base font-semibold text-white">No video generations yet</h2>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Submit a Text-to-Video or Image-to-Video prompt in the Studio to see live queue progress
            and completed MP4 downloads here.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="mt-2 px-4 py-2 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400"
          >
            Go to Video Generator
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredGenerations.map((gen) => (
            <article
              key={gen.id}
              className="rounded-xl border border-white/10 bg-[#12141A] overflow-hidden flex flex-col"
            >
              <div className="aspect-video bg-[#07080B] flex items-center justify-center">
                {gen.status === 'completed' && gen.videoUrl && !brokenVideoIds[gen.id] ? (
                  <video
                    src={gen.videoUrl}
                    controls
                    playsInline
                    onError={() => setBrokenVideoIds((prev) => ({ ...prev, [gen.id]: true }))}
                    className="w-full h-full object-contain"
                  />
                ) : gen.status === 'completed' && brokenVideoIds[gen.id] ? (
                  <div className="p-4 text-center space-y-1">
                    <AlertCircle className="w-6 h-6 text-amber-400 mx-auto" />
                    <p className="text-xs text-zinc-300">Video preview unavailable</p>
                  </div>
                ) : gen.status === 'failed' ? (
                  <div className="p-4 text-center space-y-1.5">
                    <AlertCircle className="w-6 h-6 text-red-400 mx-auto" />
                    <p className="text-xs font-medium text-red-200">Generation Failed</p>
                    <p className="text-[11px] text-zinc-400 line-clamp-3">{gen.errorMessage}</p>
                  </div>
                ) : (
                  <div className="p-4 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-amber-400 capitalize">
                      {gen.status} ({gen.progressPercent}%)
                    </p>
                    <p className="text-[11px] text-zinc-400">{gen.modelName}</p>
                  </div>
                )}
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                    <span>
                      {gen.modelName} · {gen.resolution} · {gen.aspectRatio} ·{' '}
                      {formatDurationLabel(gen.durationSeconds)}
                    </span>
                    <span
                      className={
                        gen.status === 'completed'
                          ? 'text-emerald-400 font-medium'
                          : gen.status === 'failed'
                          ? 'text-red-400 font-medium'
                          : 'text-amber-400 font-medium'
                      }
                    >
                      {gen.status}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-100 line-clamp-2">{gen.prompt}</p>
                  {(gen.totalScenes ?? 0) > 1 && (
                    <p className="text-[11px] text-zinc-400 tabular-nums">
                      Scenes: {gen.completedScenes ?? 0} / {gen.totalScenes}
                    </p>
                  )}
                  {(gen.downloadCount ?? 0) > 0 && (
                    <p className="text-[11px] text-emerald-400 tabular-nums">
                      Downloaded {gen.downloadCount}x
                    </p>
                  )}
                  {gen.fallbackUsed && (
                    <p className="text-[11px] text-amber-300">
                      Free fallback used ({gen.modelName})
                    </p>
                  )}
                  {gen.creditsRefunded && (
                    <p className="text-[11px] text-emerald-400">
                      {gen.creditCost} reserved credits restored
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDetails(gen)}
                      aria-label={`View generation details for ${gen.id}`}
                      className="p-2 rounded-lg border border-white/10 text-zinc-300 hover:text-white hover:bg-white/5"
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === gen.id}
                      onClick={() => handleDelete(gen.id)}
                      aria-label={`Delete video ${gen.id}`}
                      className="p-2 rounded-lg border border-white/10 text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {gen.status === 'completed' && gen.videoUrl && (
                    <a
                      href={gen.videoUrl.replace('/stream', '/download')}
                      download
                      onClick={() => setTimeout(() => void refreshDashboard(), 1200)}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs hover:bg-amber-400 inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download MP4</span>
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Download History */}
      <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Download History</h2>
          <span className="text-xs text-zinc-400 tabular-nums">
            {downloadedVideos.length} downloaded video{downloadedVideos.length === 1 ? '' : 's'}
          </span>
        </div>
        {downloadedVideos.length === 0 ? (
          <p className="text-xs text-zinc-500">
            No MP4 downloads recorded yet. Click Download MP4 on any completed video to log it here.
          </p>
        ) : (
          <div className="divide-y divide-white/5 max-h-60 overflow-y-auto">
            {downloadedVideos.map((v) => (
              <div
                key={v.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-zinc-200 truncate">{v.prompt}</p>
                  <p className="text-[11px] text-zinc-500 font-mono">
                    {v.modelName} · {v.resolution} · {formatDurationLabel(v.durationSeconds)}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                  <span className="text-emerald-400">{v.downloadCount ?? 0} downloads</span>
                  {v.lastDownloadedAt && (
                    <span className="text-zinc-500">
                      {new Date(v.lastDownloadedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Credit Transaction History & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Credit Transaction History</h2>
          {transactions.length === 0 ? (
            <p className="text-xs text-zinc-500">No credit transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
              {transactions.slice(0, 20).map((tx) => (
                <div
                  key={tx.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-zinc-200 truncate">{tx.description}</p>
                    <p className="text-[11px] text-zinc-500 font-mono">
                      {tx.type} · {new Date(tx.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                      tx.amount > 0
                        ? 'text-emerald-400'
                        : tx.amount < 0
                        ? 'text-amber-400'
                        : 'text-zinc-400'
                    }`}
                  >
                    {tx.amount > 0 ? `+${tx.amount}` : tx.amount} cr
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-white/10 bg-[#12141A] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Recent Generation Activity</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-zinc-500">No generation activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-white/5 max-h-72 overflow-y-auto">
              {logs.slice(0, 20).map((log) => (
                <div
                  key={log.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <span className="text-zinc-300">{log.message}</span>
                  <span className="text-zinc-500 font-mono tabular-nums shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Details Modal */}
      {selectedDetails && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#12141A] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Generation Details</h3>
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Close
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-zinc-500">ID</dt>
                <dd className="font-mono text-zinc-200">{selectedDetails.id}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Model</dt>
                <dd className="text-zinc-200">{selectedDetails.modelName}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Mode</dt>
                <dd className="text-zinc-200">{selectedDetails.mode}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Format</dt>
                <dd className="text-zinc-200">
                  {selectedDetails.resolution} · {selectedDetails.aspectRatio} ·{' '}
                  {formatDurationLabel(selectedDetails.durationSeconds)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-zinc-500">Prompt</dt>
                <dd className="text-zinc-200 mt-0.5">{selectedDetails.prompt}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-zinc-500">Enhanced Cinematic Directive</dt>
                <dd className="text-zinc-400 mt-0.5">{selectedDetails.enhancedPrompt}</dd>
              </div>
              {(selectedDetails.totalScenes ?? 0) > 1 && (
                <div className="col-span-2">
                  <dt className="text-zinc-500">
                    Scenes ({selectedDetails.completedScenes ?? 0} / {selectedDetails.totalScenes})
                  </dt>
                  <dd className="text-zinc-300 mt-1 space-y-1 max-h-32 overflow-y-auto">
                    {selectedDetails.scenes?.map((sc) => (
                      <div key={sc.sceneIndex} className="flex justify-between gap-2 text-[11px]">
                        <span className="truncate">{sc.title}</span>
                        <span className="font-mono text-zinc-400">{sc.status}</span>
                      </div>
                    ))}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-zinc-500">Downloads</dt>
                <dd className="font-mono text-zinc-200 tabular-nums">
                  {selectedDetails.downloadCount ?? 0}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
